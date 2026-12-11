package app

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"strings"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/history"
	"Folio_V2/internal/pdf"
	"Folio_V2/internal/storage"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func (a *App) ChoosePDF() (string, error) {
	path, err := a.desktop.Dialog.OpenFile().
		AttachToWindow(a.window).
		SetTitle("Open PDF").
		AddFilter("PDF documents (*.pdf)", "*.pdf").
		PromptForSingleSelection()
	if err != nil {
		return "", fmt.Errorf("open file dialog: %w", err)
	}
	return path, nil
}

func (a *App) OpenPDF(path string) (*domain.DocumentView, error) {
	return a.openDocument(func() (*domain.StudioDocument, error) { return a.pdf.OpenFile(a.lifetime, path) })
}

func (a *App) Samples() []domain.SampleDescriptor {
	return pdf.Samples()
}

func (a *App) OpenSample(id string) (*domain.DocumentView, error) {
	return a.openDocument(func() (*domain.StudioDocument, error) { return a.pdf.OpenSample(a.lifetime, id) })
}

func (a *App) RenderPage(id string, index, token int, zoom, dpr float64, images []domain.Overlay) (string, error) {
	for _, image := range images {
		if image.Kind != domain.EmbeddedImage || !finiteOverlayNumber(image.Rect.X) || !finiteOverlayNumber(image.Rect.Y) {
			return "", fmt.Errorf("invalid image preview request")
		}
	}
	result, err := a.pdf.RenderPage(id, index, token, zoom, dpr, images...)
	if errors.Is(err, context.Canceled) {
		return "", nil
	}
	return result, err
}

func (a *App) CancelRender(id string, index, token int) {
	a.pdf.CancelRender(id, index, token)
}

func (a *App) openDocument(load func() (*domain.StudioDocument, error)) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if err := a.flushDraft(); err != nil {
		return nil, err
	}
	document, err := load()
	if err != nil {
		return nil, err
	}
	data, err := a.pdf.SourceBytes(document.ID)
	if err != nil {
		return nil, err
	}
	state := domain.DocumentState{ID: document.ID, Title: document.Title, Pages: pdf.PageRefs(document)}
	if strings.TrimSpace(state.Title) == "" {
		state.Title = document.Source.FileName
	}
	sources := map[string][]byte{document.Source.ID: data}
	return a.startSession(state, document, sources, "Opened document"), nil
}

func (a *App) startSession(state domain.DocumentState, preview *domain.StudioDocument, sources map[string][]byte, label string) *domain.DocumentView {
	a.active = &documentSession{
		state: state, preview: preview, sources: sources,
		history: history.New(state, label, a.settings.HistoryLimit),
	}
	return a.active.view()
}

func (a *App) ListDrafts() ([]storage.DraftInfo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.store.ListDrafts()
}

func (a *App) OpenDraft(id string) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.active != nil && a.active.state.ID == id {
		return a.active.view(), nil
	}
	if err := a.flushDraft(); err != nil {
		return nil, err
	}
	state, sources, err := a.store.LoadDraft(id)
	if err != nil {
		return nil, err
	}
	preview, err := a.pdf.OpenPages(a.lifetime, state, sources)
	if err != nil {
		return nil, err
	}
	return a.startSession(state, preview, sources, "Opened draft"), nil
}

func (a *App) DeleteDraft(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.active != nil && a.active.state.ID == id {
		return fmt.Errorf("switch documents before deleting this draft")
	}
	return a.store.DeleteDraft(id)
}

func (a *App) SaveDraft(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.active == nil || a.active.state.ID != id {
		return nil
	}
	return a.flushDraft()
}

func (a *App) flushDraft() error {
	if a.active == nil || !a.active.dirty {
		return nil
	}
	if err := a.store.SaveDraft(a.active.state, a.active.sources); err != nil {
		return err
	}
	a.active.dirty = false
	return nil
}

func (a *App) LoadSettings() (domain.StudioPreferences, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	settings, err := a.store.LoadSettings()
	if err == nil {
		a.settings = settings
	}
	return settings, err
}

func (a *App) UpdateSettings(settings domain.StudioPreferences) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if err := a.store.SaveSettings(settings); err != nil {
		return nil, err
	}
	a.settings = settings
	if a.active == nil {
		return nil, nil
	}
	a.active.history.SetLimit(settings.HistoryLimit)
	a.active.pruneSources()
	return a.active.view(), nil
}

func (a *App) ExtractPages(id string, ids []string) (bool, error) {
	if len(ids) == 0 {
		return false, fmt.Errorf("select at least one page")
	}
	state, pages, sources, err := a.exportSnapshot(id, ids)
	if err != nil {
		return false, err
	}
	return a.savePDF(state, pages, sources, "Extract selected pages",
		fmt.Sprintf("%s (extracted %dp).pdf", safeName(state.Title), len(pages)))
}

func (a *App) ExportFinalPDF(id string) (bool, error) {
	state, pages, sources, err := a.exportSnapshot(id, nil)
	if err != nil {
		return false, err
	}
	return a.savePDF(state, pages, sources, "Export final PDF", strings.TrimSuffix(safeName(state.Title), ".pdf")+".pdf")
}

func (a *App) savePDF(state domain.DocumentState, pages []domain.PageRef, sources map[string][]byte, title, filename string) (bool, error) {
	path, err := a.desktop.Dialog.SaveFileWithOptions(&application.SaveFileDialogOptions{
		Window: a.window, Title: title, Filename: filename,
		Filters: []application.FileFilter{{DisplayName: "PDF documents (*.pdf)", Pattern: "*.pdf"}},
	}).PromptForSingleSelection()
	if err != nil || path == "" {
		return false, err
	}
	if !strings.HasSuffix(strings.ToLower(path), ".pdf") {
		path += ".pdf"
	}
	data, err := pdf.Export(a.lifetime, state, pages, sources)
	if err != nil {
		return false, err
	}
	if err := storage.WriteFile(path, data); err != nil {
		return false, err
	}
	return true, nil
}

func (a *App) exportSnapshot(id string, ids []string) (domain.DocumentState, []domain.PageRef, map[string][]byte, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.session(id)
	if err != nil {
		return domain.DocumentState{}, nil, nil, err
	}
	pages := session.state.Pages
	if ids != nil {
		pages, err = pdf.SelectPages(pages, ids)
		if err != nil {
			return domain.DocumentState{}, nil, nil, err
		}
	}
	return session.state, pages, maps.Clone(session.sources), nil
}

func safeName(title string) string {
	return strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, title)
}
