package pdf

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/enums"
	"github.com/klippa-app/go-pdfium/references"
	"github.com/klippa-app/go-pdfium/requests"
)

// ExtractDocumentGlyphs keeps the PDFium fallback tied to the active preview lifetime.
func (s *Service) ExtractDocumentGlyphs(ctx context.Context, id, family string) (domain.HybridFontFamily, error) {
	src := s.sources.get(id)
	if src == nil {
		return domain.HybridFontFamily{}, fmt.Errorf("the glyph source document has changed")
	}
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(src.ctx, cancel)
	defer cancel()
	defer stop()
	primary, err := ExtractGlyphs(ctx, src.data, family)
	if err != nil {
		return primary, err
	}
	renderer, ok := s.renderer.(*PDFiumRenderer)
	if !ok {
		return primary, nil
	}
	return renderer.completeOutlines(ctx, src, primary)
}

func (r *PDFiumRenderer) completeOutlines(ctx context.Context, src *source, primary domain.HybridFontFamily) (_ domain.HybridFontFamily, err error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	instance, err := r.pool.GetInstanceWithContext(ctx)
	if err != nil {
		return primary, err
	}
	terminated := make(chan error, 1)
	stop := context.AfterFunc(ctx, func() { terminated <- instance.Kill() })
	defer func() {
		if stop() {
			err = errors.Join(err, instance.Close())
		} else {
			err = errors.Join(ctx.Err(), <-terminated)
		}
	}()
	document, err := instance.OpenDocument(&requests.OpenDocument{FileReader: bytes.NewReader(src.data), FileReaderSize: int64(len(src.data))})
	if err != nil {
		return primary, fmt.Errorf("open PDFium outline source: %w", err)
	}
	return pdfiumOutlines(ctx, instance, document.Document, len(src.document.Pages), primary)
}

type outlineReader struct {
	ctx      context.Context
	instance pdfium.Pdfium
	family   string
	found    map[domain.FontStyle]map[string]glyph
}

func pdfiumOutlines(ctx context.Context, instance pdfium.Pdfium, doc references.FPDF_DOCUMENT, pages int, primary domain.HybridFontFamily) (domain.HybridFontFamily, error) {
	reader := outlineReader{ctx: ctx, instance: instance, family: primary.Family, found: map[domain.FontStyle]map[string]glyph{}}
	for _, style := range fontStyles() {
		reader.found[style] = map[string]glyph{}
		for _, g := range styleVariant(primary, style).Glyphs {
			reader.found[style][g.Character] = g
		}
	}
	for index := range pages {
		if err := ctx.Err(); err != nil {
			return primary, err
		}
		if err := reader.page(requests.Page{ByIndex: &requests.PageByIndex{Document: doc, Index: index}}); err != nil {
			return primary, fmt.Errorf("read PDFium outlines on page %d: %w", index+1, err)
		}
	}
	return classifyOutlines(ctx, primary.Family, func(add func(domain.FontStyle, glyph)) {
		for style, glyphs := range reader.found {
			for _, g := range glyphs {
				add(style, g)
			}
		}
	})
}

func (r outlineReader) page(page requests.Page) (err error) {
	count, err := r.instance.FPDFPage_CountObjects(&requests.FPDFPage_CountObjects{Page: page})
	if err != nil {
		return err
	}
	text, err := r.instance.FPDFText_LoadPage(&requests.FPDFText_LoadPage{Page: page})
	if err != nil {
		return err
	}
	defer func() {
		_, closeErr := r.instance.FPDFText_ClosePage(&requests.FPDFText_ClosePage{TextPage: text.TextPage})
		err = errors.Join(err, closeErr)
	}()
	for i := range count.Count {
		if err := r.ctx.Err(); err != nil {
			return err
		}
		object, err := r.instance.FPDFPage_GetObject(&requests.FPDFPage_GetObject{Page: page, Index: i})
		if err != nil {
			return err
		}
		r.object(object.PageObject, text.TextPage, 0)
	}
	return r.ctx.Err()
}

func (r outlineReader) object(object references.FPDF_PAGEOBJECT, text references.FPDF_TEXTPAGE, depth int) {
	if depth > 32 || r.ctx.Err() != nil {
		return
	}
	kind, err := r.instance.FPDFPageObj_GetType(&requests.FPDFPageObj_GetType{PageObject: object})
	if err != nil {
		return
	}
	switch kind.Type {
	case enums.FPDF_PAGEOBJ_TEXT:
		r.textObject(object, text)
	case enums.FPDF_PAGEOBJ_FORM:
		count, err := r.instance.FPDFFormObj_CountObjects(&requests.FPDFFormObj_CountObjects{PageObject: object})
		if err != nil {
			return
		}
		for i := range count.Count {
			if r.ctx.Err() != nil {
				return
			}
			child, err := r.instance.FPDFFormObj_GetObject(&requests.FPDFFormObj_GetObject{PageObject: object, Index: uint64(i)})
			if err == nil {
				r.object(child.PageObject, text, depth+1)
			}
		}
	}
}

func (r outlineReader) textObject(obj references.FPDF_PAGEOBJECT, page references.FPDF_TEXTPAGE) {
	font, err := r.instance.FPDFTextObj_GetFont(&requests.FPDFTextObj_GetFont{PageObject: obj})
	if err != nil {
		return
	}
	embedded, err := r.instance.FPDFFont_GetIsEmbedded(&requests.FPDFFont_GetIsEmbedded{Font: font.Font})
	if err != nil || !embedded.IsEmbedded {
		return
	}
	base, err := r.instance.FPDFFont_GetBaseFontName(&requests.FPDFFont_GetBaseFontName{Font: font.Font})
	if err != nil {
		return
	}
	family, err := r.instance.FPDFFont_GetFamilyName(&requests.FPDFFont_GetFamilyName{Font: font.Font})
	if !sameFontFamily(fontFamily(base.BaseFontName), r.family) && (err != nil || !sameFontFamily(family.FamilyName, r.family)) {
		return
	}
	text, err := r.instance.FPDFTextObj_GetText(&requests.FPDFTextObj_GetText{PageObject: obj, TextPage: page})
	if err != nil {
		return
	}
	style := faceStyle(base.BaseFontName)
	for _, char := range strings.TrimSpace(text.Text) {
		if r.ctx.Err() != nil {
			return
		}
		key := string(char)
		regular := r.found[domain.FontRegular][key]
		if char <= ' ' || char == '\ufffd' || r.found[style][key].Character != "" {
			continue
		}
		// If stream extraction already classified this glyph, preserve that geometry.
		if !style.Italic() && r.found[styleOf(style.Bold(), true)][key].Character != "" {
			continue
		}
		if g, ok := readPDFiumGlyph(r.ctx, r.instance, font.Font, char); ok {
			classified := classifyGlyph(g, style, glyphStem(regular))
			r.found[classified][key] = g
		}
	}
}

func readPDFiumGlyph(ctx context.Context, instance pdfium.Pdfium, font references.FPDF_FONT, char rune) (glyph, bool) {
	outline, err := instance.FPDFFont_GetGlyphPath(&requests.FPDFFont_GetGlyphPath{Font: font, Glyph: uint32(char), FontSize: 1000})
	if err != nil {
		return glyph{}, false
	}
	count, err := instance.FPDFGlyphPath_CountGlyphSegments(&requests.FPDFGlyphPath_CountGlyphSegments{GlyphPath: outline.GlyphPath})
	if err != nil || count.Count < 3 || count.Count > 12000 {
		return glyph{}, false
	}
	width, err := instance.FPDFFont_GetGlyphWidth(&requests.FPDFFont_GetGlyphWidth{Font: font, Glyph: uint32(char), FontSize: 1000})
	if err != nil || width.GlyphWidth <= 0 {
		return glyph{}, false
	}
	var paths []contour
	var path contour
	var cubic []point
	for i := range count.Count {
		if ctx.Err() != nil {
			return glyph{}, false
		}
		segment, err := instance.FPDFGlyphPath_GetGlyphPathSegment(&requests.FPDFGlyphPath_GetGlyphPathSegment{GlyphPath: outline.GlyphPath, Index: i})
		if err != nil {
			return glyph{}, false
		}
		value, kind, close, ok := outlinePoint(instance, segment.GlyphPathSegment)
		if !ok {
			return glyph{}, false
		}
		switch kind {
		case enums.FPDF_SEGMENT_MOVETO:
			paths, path = finishContour(paths, path), contour{value}
		case enums.FPDF_SEGMENT_LINETO:
			path = append(path, value)
		case enums.FPDF_SEGMENT_BEZIERTO:
			cubic = append(cubic, value)
			if len(cubic) == 3 {
				path, cubic = flattenCurve(path, cubic), cubic[:0]
			}
		}
		if close {
			paths, path = finishContour(paths, path), nil
		}
	}
	paths = finishContour(paths, path)
	return glyph{Character: string(char), Advance: float64(width.GlyphWidth), Contours: paths, Source: "PDF"}, len(paths) > 0
}

func outlinePoint(instance pdfium.Pdfium, segment references.FPDF_PATHSEGMENT) (point, enums.FPDF_SEGMENT, bool, bool) {
	p, pointErr := instance.FPDFPathSegment_GetPoint(&requests.FPDFPathSegment_GetPoint{PathSegment: segment})
	kind, kindErr := instance.FPDFPathSegment_GetType(&requests.FPDFPathSegment_GetType{PathSegment: segment})
	close, closeErr := instance.FPDFPathSegment_GetClose(&requests.FPDFPathSegment_GetClose{PathSegment: segment})
	if errors.Join(pointErr, kindErr, closeErr) != nil {
		return point{}, 0, false, false
	}
	return point{X: float64(p.X) * 1000, Y: float64(p.Y) * 1000}, kind.Type, close.IsClose, true
}
