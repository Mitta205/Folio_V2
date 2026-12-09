package pdf

import (
	"bytes"
	"context"
	"fmt"
	"slices"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

// Export preserves the selected source pages and adds edits as PDF content.
// Note numbers are evaluated against the complete document, including on extraction.
func Export(c context.Context, state domain.DocumentState, pages []domain.PageRef, sources map[string][]byte) ([]byte, error) {
	if err := c.Err(); err != nil {
		return nil, err
	}
	data, err := BuildPages(c, pages, sources)
	if err != nil || len(state.TextEdits)+len(state.Overlays) == 0 {
		return data, err
	}
	doc, err := api.ReadValidateAndOptimize(c, bytes.NewReader(data), configuration(), nil)
	if err != nil {
		return nil, fmt.Errorf("read pages for export: %w", err)
	}
	edits := indexExportEdits(state)
	for i, ref := range pages {
		if err := c.Err(); err != nil {
			return nil, err
		}
		if page := edits[ref.ID]; page != nil {
			if err := exportPage(c, doc, i+1, page); err != nil {
				return nil, fmt.Errorf("export page %d: %w", i+1, err)
			}
		}
	}
	var result bytes.Buffer
	if err := api.WriteContext(c, doc, &result); err != nil {
		return nil, fmt.Errorf("write edited PDF: %w", err)
	}
	return result.Bytes(), nil
}

type pageEdits struct {
	text     []domain.TextBlock
	overlays []domain.Overlay
	notes    map[string]int
}

func indexExportEdits(state domain.DocumentState) map[string]*pageEdits {
	pages := make(map[string]*pageEdits, len(state.Pages))
	for _, page := range state.Pages {
		pages[page.ID] = &pageEdits{}
	}
	for _, block := range state.TextEdits {
		if page := pages[block.PageID]; page != nil {
			page.text = append(page.text, block)
		}
	}
	for _, overlay := range state.Overlays {
		if page := pages[overlay.PageID]; page != nil {
			page.overlays = append(page.overlays, overlay)
		}
	}
	number := 0
	for _, ref := range state.Pages {
		page := pages[ref.ID]
		if len(page.text)+len(page.overlays) == 0 {
			delete(pages, ref.ID)
			continue
		}
		for _, overlay := range page.overlays {
			if overlay.Kind != "note" {
				continue
			}
			if page.notes == nil {
				page.notes = make(map[string]int)
			}
			number++
			page.notes[overlay.ID] = number
		}
	}
	return pages
}

type exportCanvas struct {
	context.Context
	doc       *model.Context
	resources types.Dict
	content   bytes.Buffer
}

func exportPage(c context.Context, doc *model.Context, number int, edits *pageEdits) error {
	page, _, attrs, err := doc.PageDict(c, number, true)
	if err != nil {
		return err
	}
	canvas := &exportCanvas{Context: c, doc: doc, resources: types.NewDict()}
	if attrs.Resources != nil {
		canvas.resources = attrs.Resources.Clone().(types.Dict)
	}
	for _, text := range edits.text {
		canvas.maskText(text)
	}
	for _, text := range edits.text {
		if err := canvas.drawText(text); err != nil {
			return err
		}
	}
	for _, overlay := range edits.overlays {
		if err := canvas.drawOverlay(overlay, edits.notes[overlay.ID]); err != nil {
			return err
		}
	}
	if canvas.content.Len() == 0 {
		return nil
	}
	return canvas.appendTo(page, attrs)
}

// displayMatrix maps top-down displayed points to the unrotated PDF crop box.
// /Rotate remains on the original page, so source vectors and annotations stay intact.
func displayMatrix(attrs *model.InheritedPageAttrs) [6]float64 {
	box := attrs.CropBox
	if box == nil {
		box = attrs.MediaBox
	}
	x, y, right, top := box.LL.X, box.LL.Y, box.UR.X, box.UR.Y
	switch (attrs.Rotate%360 + 360) % 360 {
	case 90:
		return [6]float64{0, 1, 1, 0, x, y}
	case 180:
		return [6]float64{-1, 0, 0, 1, right, y}
	case 270:
		return [6]float64{0, -1, -1, 0, right, top}
	default:
		return [6]float64{1, 0, 0, -1, x, top}
	}
}

func (p *exportCanvas) appendTo(page types.Dict, attrs *model.InheritedPageAttrs) error {
	if err := p.Err(); err != nil {
		return err
	}
	prefix, err := p.stream([]byte("q\n"))
	if err != nil {
		return err
	}
	m := displayMatrix(attrs)
	header := fmt.Appendf(nil, "\nQ\nq\n%.6f %.6f %.6f %.6f %.6f %.6f cm\n", m[0], m[1], m[2], m[3], m[4], m[5])
	suffix, err := p.stream(slices.Concat(header, p.content.Bytes(), []byte("Q\n")))
	if err != nil {
		return err
	}
	contents := types.Array{*prefix}
	if original, ok := page.Find("Contents"); ok {
		value, err := p.doc.Dereference(original)
		if err != nil {
			return err
		}
		switch v := value.(type) {
		case types.Array:
			contents = append(contents, v...)
		case types.StreamDict:
			contents = append(contents, original)
		case nil:
		default:
			return fmt.Errorf("unexpected page contents %T", value)
		}
	}
	page["Contents"] = append(contents, *suffix)
	page["Resources"] = p.resources
	return nil
}

func (p *exportCanvas) stream(data []byte) (*types.IndirectRef, error) {
	stream, err := p.doc.NewStreamDictForBuf(data)
	if err != nil {
		return nil, err
	}
	if err := stream.Encode(); err != nil {
		return nil, err
	}
	return p.doc.IndRefForNewObject(*stream)
}

func (p *exportCanvas) resource(group string, object types.Object) (string, error) {
	dict, err := p.doc.DereferenceDict(p.resources[group])
	if err != nil {
		return "", err
	}
	if dict == nil {
		dict = types.NewDict()
	} else {
		dict = dict.Clone().(types.Dict)
	}
	name := fmt.Sprintf("Folio%d", len(dict))
	for index := len(dict) + 1; dict[name] != nil; index++ {
		name = fmt.Sprintf("Folio%d", index)
	}
	dict[name] = object
	p.resources[group] = dict
	return name, nil
}

func (p *exportCanvas) write(format string, values ...any) {
	fmt.Fprintf(&p.content, format, values...)
}

func (p *exportCanvas) localRect(r domain.RectPt, angle int) (w, h float64) {
	switch angle {
	case 90:
		p.write("0 1 -1 0 %.6f %.6f cm\n", r.X+r.W, r.Y)
		return r.H, r.W
	case 180:
		p.write("-1 0 0 -1 %.6f %.6f cm\n", r.X+r.W, r.Y+r.H)
	case 270:
		p.write("0 -1 1 0 %.6f %.6f cm\n", r.X, r.Y+r.H)
		return r.H, r.W
	default:
		p.write("1 0 0 1 %.6f %.6f cm\n", r.X, r.Y)
	}
	return r.W, r.H
}
