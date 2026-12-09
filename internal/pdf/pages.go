package pdf

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"io"
	"slices"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

func PageRefs(document *domain.StudioDocument) []domain.PageRef {
	pages := make([]domain.PageRef, len(document.Pages))
	for i := range pages {
		pages[i] = domain.PageRef{ID: rand.Text(), SourceID: document.Source.ID, Index: i}
	}
	return pages
}

func (s *Service) SourceBytes(id string) ([]byte, error) {
	src := s.sources.get(id)
	if src == nil {
		return nil, fmt.Errorf("PDF source is unavailable")
	}
	return bytes.Clone(src.data), nil
}

// ReadPageSource validates a merge input without replacing the open document.
func ReadPageSource(ctx context.Context, path string) ([]domain.PageRef, []byte, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	service := NewService(nil)
	document, err := service.OpenFile(ctx, path)
	if err != nil {
		return nil, nil, err
	}
	return PageRefs(document), service.sources.get(document.ID).data, nil
}

func selectedPageIDs(pages []domain.PageRef, ids []string) (map[string]bool, error) {
	if len(ids) == 0 {
		return nil, fmt.Errorf("select at least one page")
	}
	selected := make(map[string]bool, len(ids))
	for _, id := range ids {
		if selected[id] || !slices.ContainsFunc(pages, func(page domain.PageRef) bool { return page.ID == id }) {
			return nil, fmt.Errorf("invalid page selection")
		}
		selected[id] = true
	}
	return selected, nil
}

func SelectPages(pages []domain.PageRef, ids []string) ([]domain.PageRef, error) {
	selected, err := selectedPageIDs(pages, ids)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(slices.Clone(pages), func(page domain.PageRef) bool { return !selected[page.ID] }), nil
}

// EditPages returns a fresh page sequence with stable IDs for existing occurrences.
func EditPages(pages []domain.PageRef, action string, ids []string, added []domain.PageRef) ([]domain.PageRef, error) {
	if len(pages) == 0 {
		return nil, fmt.Errorf("the document has no pages")
	}
	next := slices.Clone(pages)
	switch action {
	case "blank":
		return append(next, domain.PageRef{ID: rand.Text()}), nil
	case "merge":
		if len(added) == 0 {
			return nil, fmt.Errorf("the merge input has no pages")
		}
		return append(next, added...), nil
	}
	selected, err := selectedPageIDs(pages, ids)
	if err != nil {
		return nil, err
	}
	switch action {
	case "rotate-right", "rotate-left":
		delta := 90
		if action == "rotate-left" {
			delta = 270
		}
		for i, page := range next {
			if selected[page.ID] {
				next[i].Rotation = (page.Rotation + delta) % 360
			}
		}
	case "duplicate", "reorder":
		return moveOrDuplicate(next, action, ids)
	case "delete":
		if len(selected) == len(pages) {
			return nil, fmt.Errorf("keep at least one page in the document")
		}
		next = slices.DeleteFunc(next, func(page domain.PageRef) bool { return selected[page.ID] })
	default:
		return nil, fmt.Errorf("unknown page action %q", action)
	}
	return next, nil
}

func moveOrDuplicate(pages []domain.PageRef, action string, ids []string) ([]domain.PageRef, error) {
	from := slices.IndexFunc(pages, func(page domain.PageRef) bool { return page.ID == ids[0] })
	page := pages[from]
	if action == "duplicate" && len(ids) == 1 {
		page.ID = rand.Text()
		return slices.Insert(pages, from+1, page), nil
	}
	if action == "reorder" && len(ids) == 2 {
		target := slices.IndexFunc(pages, func(page domain.PageRef) bool { return page.ID == ids[1] })
		return slices.Insert(slices.Delete(pages, from, from+1), target, page), nil
	}
	return nil, fmt.Errorf("invalid selection for %s", action)
}

func blankPDF(ctx context.Context) ([]byte, error) {
	const letter = `{"paper":"Letter","pages":{"1":{"content":{}}}}`
	var result bytes.Buffer
	if err := api.Create(ctx, nil, strings.NewReader(letter), &result, configuration()); err != nil {
		return nil, fmt.Errorf("create blank Letter page: %w", err)
	}
	return result.Bytes(), nil
}

// BuildPages materializes a sequence for preview or vector extraction from immutable sources.
func BuildPages(ctx context.Context, pages []domain.PageRef, sources map[string][]byte) ([]byte, error) {
	if len(pages) == 0 {
		return nil, fmt.Errorf("the document has no pages")
	}
	var chunks []io.ReadSeeker
	var blank []byte
	for len(pages) > 0 {
		sourceID := pages[0].SourceID
		count := 1
		for count < len(pages) && pages[count].SourceID == sourceID {
			count++
		}
		data := sources[sourceID]
		if sourceID == "" {
			if blank == nil {
				var err error
				blank, err = blankPDF(ctx)
				if err != nil {
					return nil, err
				}
			}
			data = blank
		}
		segment, err := collectPages(ctx, data, pages[:count])
		if err != nil {
			return nil, err
		}
		if count == len(pages) && len(chunks) == 0 {
			return segment, nil
		}
		chunks = append(chunks, bytes.NewReader(segment))
		pages = pages[count:]
	}

	var result bytes.Buffer
	if err := api.MergeRaw(ctx, chunks, &result, false, configuration()); err != nil {
		return nil, fmt.Errorf("merge PDF pages: %w", err)
	}
	return result.Bytes(), nil
}

func collectPages(ctx context.Context, data []byte, pages []domain.PageRef) ([]byte, error) {
	if len(data) == 0 {
		return nil, fmt.Errorf("original PDF source is missing")
	}
	original, err := api.ReadValidateAndOptimize(ctx, bytes.NewReader(data), configuration(), nil)
	if err != nil {
		return nil, fmt.Errorf("read original PDF pages: %w", err)
	}
	numbers := make([]int, len(pages))
	rotations := make(map[int]types.IntSet)
	unchanged := len(pages) == original.PageCount
	for i, page := range pages {
		if page.Index < 0 || page.Index >= original.PageCount || page.Rotation%90 != 0 {
			return nil, fmt.Errorf("invalid source reference for page %d", i+1)
		}
		numbers[i] = page.Index + 1
		unchanged = unchanged && i == page.Index && page.Rotation == 0
		if page.Rotation != 0 {
			if rotations[page.Rotation] == nil {
				rotations[page.Rotation] = types.IntSet{}
			}
			rotations[page.Rotation][i+1] = true
		}
	}
	if unchanged {
		return bytes.Clone(data), nil
	}
	result, err := pdfcpu.ExtractPages(ctx, original, numbers, false)
	if err != nil {
		return nil, fmt.Errorf("collect PDF pages: %w", err)
	}
	if err := result.EnsurePageCount(); err != nil {
		return nil, fmt.Errorf("count collected PDF pages: %w", err)
	}
	for rotation, selection := range rotations {
		if err := pdfcpu.RotatePages(ctx, result, selection, rotation); err != nil {
			return nil, fmt.Errorf("rotate PDF pages: %w", err)
		}
	}
	var output bytes.Buffer
	if err := api.WriteContext(ctx, result, &output); err != nil {
		return nil, fmt.Errorf("write PDF pages: %w", err)
	}
	return output.Bytes(), nil
}

func (s *Service) OpenPages(ctx context.Context, state domain.DocumentState, sources map[string][]byte) (*domain.StudioDocument, error) {
	data, err := BuildPages(ctx, state.Pages, sources)
	if err != nil {
		return nil, err
	}
	return s.open(ctx, "Preview.pdf", data)
}

// RotatePageText carries text edits to the orientation of the re-extracted page.
func RotatePageText(block domain.TextBlock, size domain.PageDescriptor, delta int) domain.TextBlock {
	if delta == 0 {
		return block
	}
	block.Rect = rotateTextRect(block.Rect, size.WidthPt, size.HeightPt, delta)
	block.Angle = (block.Angle + delta) % 360
	block.OriginalLineRects = slices.Clone(block.OriginalLineRects)
	for i, rect := range block.OriginalLineRects {
		block.OriginalLineRects[i] = rotateTextRect(rect, size.WidthPt, size.HeightPt, delta)
	}
	return block
}

func (s *Service) RenderThumbnail(id string, index int) (string, error) {
	src := s.sources.get(id)
	if src == nil || src.ctx.Err() != nil {
		return "", context.Canceled
	}
	if index < 0 || index >= len(src.document.Pages) {
		return "", fmt.Errorf("invalid thumbnail page")
	}
	page := src.document.Pages[index]
	scale := 320 / max(page.WidthPt, page.HeightPt)
	width, height := max(1, int(page.WidthPt*scale)), max(1, int(page.HeightPt*scale))
	data, err := s.renderer.Render(src.ctx, bytes.NewReader(src.data), index, width, height)
	if err != nil {
		return "", fmt.Errorf("render thumbnail %d: %w", index+1, err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(data), src.ctx.Err()
}
