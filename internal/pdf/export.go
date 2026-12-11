package pdf

import (
	"bytes"
	"context"
	"fmt"
	"slices"
	"strings"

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
	fonts, err := prepareExportFonts(c, doc, state.TextEdits)
	if err != nil {
		return nil, err
	}
	for i, ref := range pages {
		if err := c.Err(); err != nil {
			return nil, err
		}
		if page := edits[ref.ID]; page != nil {
			if images := overlayImages(page.overlays); len(images) != 0 {
				if _, err := walkImagePage(c, doc, i+1, ref.ID, images); err != nil {
					return nil, fmt.Errorf("export embedded images on page %d: %w", i+1, err)
				}
			}
			if err := exportPage(c, doc, i+1, page, fonts); err != nil {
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

func exportPage(c context.Context, doc *model.Context, number int, edits *pageEdits, fonts map[exportFace]*embeddedFace) error {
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
		if err := canvas.drawExportText(text, fonts[exportFaceFor(text.Style)]); err != nil {
			return err
		}
	}
	for _, overlay := range edits.overlays {
		if overlay.Kind == domain.EmbeddedImage {
			continue
		}
		if err := canvas.drawOverlay(overlay, edits.notes[overlay.ID]); err != nil {
			return err
		}
	}
	if canvas.content.Len() == 0 {
		return nil
	}
	return canvas.appendTo(page, attrs)
}

type fontLibraryKey struct{}

// WithFontLibrary supplies installed font assets to exports made in this context.
func WithFontLibrary(ctx context.Context, load func() ([]domain.FontAsset, error)) context.Context {
	return context.WithValue(ctx, fontLibraryKey{}, load)
}

type exportFace struct {
	name  string
	style domain.FontStyle
}

func exportFaceFor(style domain.TextStyle) exportFace {
	name := style.Font
	if style.RawName != "" && stripFontSubset(style.RawName) == name {
		name = style.RawName
	}
	named := faceStyle(name)
	return exportFace{name, styleOf(style.Bold || named.Bold(), style.Italic || named.Italic())}
}

func (p *exportCanvas) drawExportText(block domain.TextBlock, face *embeddedFace) error {
	if face == nil {
		return p.drawText(block)
	}
	if !block.IsModified || block.Text == "" {
		return nil
	}
	var id string
	var err error
	if face.ref == nil {
		id, _, err = p.textFont(domain.TextStyle{Font: "Helvetica"})
	} else {
		id, err = p.resource("Font", *face.ref)
	}
	if err != nil {
		return err
	}
	style := block.Style
	p.write("q\n")
	width, _ := p.localRect(block.Rect, block.Angle)
	p.color(style.Ink, "rg")
	p.color(style.Ink, "RG")
	lineHeight := style.FontSize * style.LineHeight
	baseline := (lineHeight-style.FontSize)/2 + .8*style.FontSize
	for _, line := range face.lines(block.Text, style, width) {
		if err := p.Err(); err != nil {
			return err
		}
		p.drawEmbeddedLine(id, face, style, line, width, baseline)
		baseline += lineHeight
	}
	p.write("Q\n")
	return nil
}

func (p *exportCanvas) drawEmbeddedLine(id string, face *embeddedFace, style domain.TextStyle, line exportLine, width, baseline float64) {
	if line.value == "" {
		return
	}
	x, spacing, mode := 0.0, 0.0, 0
	switch style.Alignment {
	case "center":
		x = (width - line.width) / 2
	case "right":
		x = width - line.width
	case "justify":
		if spaces := strings.Count(line.value, " "); spaces > 0 && line.wrap {
			spacing = max(0, width-line.width) / float64(spaces)
		}
	}
	if style.OpticalStroke > 0 {
		mode = 2
		p.write("%.6f w 1 j\n", style.OpticalStroke)
	}
	if face.ref == nil {
		p.drawLocalOutlines(face, style, line.value, x, baseline, spacing)
		if text := winAnsi(line.value); text != "" {
			p.write("BT /%s %.6f Tf 3 Tr %.6f Tc %.6f Tw 1 0 0 -1 %.6f %.6f Tm <%x> Tj ET\n",
				id, style.FontSize, style.LetterSpacing, spacing, x, baseline, text)
		}
	} else {
		p.write("BT /%s %.6f Tf %d Tr %.6f Tc 1 0 0 -1 %.6f %.6f Tm [%s] TJ ET\n",
			id, style.FontSize, mode, style.LetterSpacing, x, baseline, face.encode(line.value, spacing*1000/style.FontSize))
	}
	p.write("%.6f w\n", max(.5, style.FontSize/16))
	end := line.width + float64(strings.Count(line.value, " "))*spacing
	if style.Underline {
		p.rule(x, baseline+style.FontSize*.1, end)
	}
	if style.Strike {
		p.rule(x, baseline-style.FontSize*.3, end)
	}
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
