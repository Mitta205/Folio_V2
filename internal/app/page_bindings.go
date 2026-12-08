package app

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/history"
	"Folio_V2/internal/pdf"
)

type documentSession struct {
	state   domain.DocumentState
	preview *domain.StudioDocument
	sources map[string][]byte
	history *history.Manager
	dirty   bool
}

func (d *documentSession) view() *domain.DocumentView {
	ids := make([]string, len(d.state.Pages))
	for i, page := range d.state.Pages {
		ids[i] = page.ID
	}
	preview := *d.preview
	preview.Title = d.state.Title
	return &domain.DocumentView{
		ID: d.state.ID, Preview: preview, PageIDs: ids,
		History: d.history.Timeline(), Dirty: d.dirty,
	}
}

func (d *documentSession) pruneSources() {
	for id := range d.sources {
		if !d.history.UsesSource(id) {
			delete(d.sources, id)
		}
	}
}

func (a *App) session(id string) (*documentSession, error) {
	if a.active == nil || a.active.state.ID != id {
		return nil, fmt.Errorf("the document is no longer active")
	}
	return a.active, nil
}

func (a *App) PageAction(id, action string, ids []string) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.session(id)
	if err != nil {
		return nil, err
	}
	pages, err := pdf.EditPages(session.state.Pages, action, ids, nil)
	if err != nil {
		return nil, err
	}
	label, detail := pageActionLabel(action, len(ids))
	return a.commitPages(session, pages, session.sources, label, detail)
}

func pageActionLabel(action string, count int) (string, string) {
	switch action {
	case "blank":
		return "Inserted blank page", "US Letter"
	case "rotate-right", "rotate-left":
		direction := "clockwise"
		if action == "rotate-left" {
			direction = "counterclockwise"
		}
		return "Rotated pages", fmt.Sprintf("%d selected · 90° %s", count, direction)
	case "delete":
		return "Deleted pages", fmt.Sprintf("%d selected", count)
	case "duplicate":
		return "Duplicated page", ""
	default:
		return "Reordered pages", ""
	}
}

func (a *App) commitPages(session *documentSession, pages []domain.PageRef, sources map[string][]byte, label, detail string) (*domain.DocumentView, error) {
	state := session.state
	state.Pages = pages
	preview, err := a.pdf.OpenPages(a.lifetime, state, sources)
	if err != nil {
		return nil, err
	}
	session.preview = preview
	session.sources = sources
	return commitChange(session, state, label, detail), nil
}

func commitChange(session *documentSession, state domain.DocumentState, label, detail string) *domain.DocumentView {
	state.EditCount++
	session.history.Record(state, label, detail)
	session.state = state
	session.dirty = true
	session.pruneSources()
	return session.view()
}

func (a *App) GoToHistory(id string, index int) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.session(id)
	if err != nil {
		return nil, err
	}
	if index == session.history.Timeline().Index {
		return session.view(), nil
	}
	state, err := session.history.At(index)
	if err != nil {
		return nil, err
	}
	if !slices.Equal(state.Pages, session.state.Pages) {
		preview, err := a.pdf.OpenPages(a.lifetime, state, session.sources)
		if err != nil {
			return nil, err
		}
		session.preview = preview
	}
	session.history.Move(index)
	session.state = state
	session.dirty = true
	return session.view(), nil
}

func (a *App) MergePDF(id string) (*domain.DocumentView, error) {
	path, err := a.ChoosePDF()
	if err != nil || path == "" {
		return nil, err
	}
	added, data, err := pdf.ReadPageSource(a.lifetime, path)
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.session(id)
	if err != nil {
		return nil, err
	}
	pages, err := pdf.EditPages(session.state.Pages, "merge", nil, added)
	if err != nil {
		return nil, err
	}
	sources := maps.Clone(session.sources)
	sources[added[0].SourceID] = data
	return a.commitPages(session, pages, sources, fmt.Sprintf("Merged %d pages", len(added)), "")
}

func (a *App) RenameDocument(id, title string) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.session(id)
	if err != nil {
		return nil, err
	}
	title = strings.TrimSpace(title)
	if title == "" {
		return nil, fmt.Errorf("enter a document title")
	}
	if title == session.state.Title {
		return session.view(), nil
	}
	state := session.state
	state.Title = title
	return commitChange(session, state, "Renamed document", title), nil
}

func (a *App) RenderThumbnail(id string, index int) (string, error) {
	url, err := a.pdf.RenderThumbnail(id, index)
	if errors.Is(err, context.Canceled) {
		return "", nil
	}
	return url, err
}
