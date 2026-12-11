package pdf

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/references"
	"github.com/klippa-app/go-pdfium/requests"
	"github.com/klippa-app/go-pdfium/responses"
)

type textSpan struct {
	text     string
	rect     domain.RectPt
	baseline float64
	style    domain.TextStyle
}

type textParagraph struct {
	lines []textSpan
}

// ExtractPageText reads the active preview, including its current crop and rotation.
func (s *Service) ExtractPageText(id string, index int, pageID string, sampler *ColorSampler) ([]domain.TextBlock, error) {
	src, err := s.textSource(id, index)
	if err != nil {
		return nil, err
	}
	renderer, ok := s.renderer.(*PDFiumRenderer)
	if !ok {
		return nil, fmt.Errorf("the page renderer does not support text extraction")
	}
	blocks, err := renderer.extractText(src.ctx, bytes.NewReader(src.data), index, pageID)
	if err != nil {
		return nil, fmt.Errorf("extract text from page %d: %w", index+1, err)
	}
	if len(blocks) > 0 {
		page, err := sampler.page(s, id, index)
		if err != nil {
			return nil, err
		}
		for i := range blocks {
			if err := src.ctx.Err(); err != nil {
				return nil, err
			}
			blocks[i].Background, blocks[i].Style.Ink = page.blockColors(blocks[i].Rect, blocks[i].OriginalLineRects)
		}
	}
	return blocks, src.ctx.Err()
}

func (r *PDFiumRenderer) extractText(ctx context.Context, data *bytes.Reader, index int, pageID string) (_ []domain.TextBlock, err error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	instance, err := r.pool.GetInstanceWithContext(ctx)
	if err != nil {
		return nil, err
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

	document, err := instance.OpenDocument(&requests.OpenDocument{FileReader: data, FileReaderSize: data.Size()})
	if err != nil {
		return nil, err
	}
	page := requests.Page{ByIndex: &requests.PageByIndex{Document: document.Document, Index: index}}
	return extractTextPage(ctx, instance, page, pageID)
}

func extractTextPage(ctx context.Context, instance pdfium.Pdfium, page requests.Page, pageID string) ([]domain.TextBlock, error) {
	bounds, err := instance.FPDF_GetPageBoundingBox(&requests.FPDF_GetPageBoundingBox{Page: page})
	if err != nil {
		return nil, err
	}
	rotation, err := instance.FPDFPage_GetRotation(&requests.FPDFPage_GetRotation{Page: page})
	if err != nil {
		return nil, err
	}
	spans, err := readTextSpans(ctx, instance, page, float64(bounds.Rect.Left), float64(bounds.Rect.Top))
	if err != nil {
		return nil, err
	}
	angle := 90 * int(rotation.PageRotation)
	width := float64(bounds.Rect.Right - bounds.Rect.Left)
	height := float64(bounds.Rect.Top - bounds.Rect.Bottom)
	paragraphs := clusterText(spans)
	blocks := make([]domain.TextBlock, len(paragraphs))
	for i, paragraph := range paragraphs {
		block := paragraph.block(fmt.Sprintf("original-%d", i), pageID)
		block.Angle = angle
		block.Rect = rotateTextRect(block.Rect, width, height, angle)
		for j := range block.OriginalLineRects {
			block.OriginalLineRects[j] = rotateTextRect(block.OriginalLineRects[j], width, height, angle)
		}
		blocks[i] = block
	}
	return blocks, ctx.Err()
}

func readTextSpans(ctx context.Context, instance pdfium.Pdfium, page requests.Page, left, top float64) ([]textSpan, error) {
	result, err := instance.GetPageTextStructured(&requests.GetPageTextStructured{
		Page: page, Mode: requests.GetPageTextStructuredModeRects, CollectFontInformation: true,
	})
	if err != nil {
		return nil, err
	}
	textPage, err := instance.FPDFText_LoadPage(&requests.FPDFText_LoadPage{Page: page})
	if err != nil {
		return nil, err
	}
	spans := make([]textSpan, 0, len(result.Rects))
	for _, line := range result.Rects {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		text, p := strings.TrimSpace(line.Text), line.PointPosition
		if text == "" || p.Right <= p.Left || p.Top <= p.Bottom {
			continue
		}
		baseline, err := textBaseline(instance, textPage.TextPage, p)
		if err != nil {
			return nil, err
		}
		spans = append(spans, textSpan{text, domain.RectPt{
			X: p.Left - left, Y: top - p.Top, W: p.Right - p.Left, H: p.Top - p.Bottom,
		}, top - baseline, extractedStyle(line.FontInformation, p.Top-p.Bottom)})
	}
	return spans, nil
}

func textBaseline(instance pdfium.Pdfium, page references.FPDF_TEXTPAGE, p responses.CharPosition) (float64, error) {
	match, err := instance.FPDFText_GetCharIndexAtPos(&requests.FPDFText_GetCharIndexAtPos{
		TextPage: page, X: p.Left + min(2, (p.Right-p.Left)/2), Y: (p.Top + p.Bottom) / 2,
		XTolerance: 2, YTolerance: 1,
	})
	if err != nil {
		return 0, err
	}
	if match.CharIndex < 0 {
		return p.Bottom, nil
	}
	origin, err := instance.FPDFText_GetCharOrigin(&requests.FPDFText_GetCharOrigin{TextPage: page, Index: match.CharIndex})
	if err != nil {
		return 0, err
	}
	return origin.Y, nil
}

func extractedStyle(font *responses.FontInformation, height float64) domain.TextStyle {
	style := domain.TextStyle{Font: "Helvetica", FontSize: max(1, height), LineHeight: 1.15, Alignment: "left"}
	if font != nil {
		if name := stripFontSubset(font.Name); name != "" {
			style.Font = name
			style.RawName = font.Name
		}
		style.DisplayName = fontDisplayName(style.Font)
		if font.RenderedSize > 0 {
			style.FontSize = font.RenderedSize
		}
		face := faceStyle(style.Font)
		style.Bold = font.Weight >= 600 || face.Bold()
		style.Italic = font.Flags&64 != 0 || face.Italic()
	}
	return style
}

func sameStyle(a, b domain.TextStyle) bool {
	return a.Font == b.Font && a.Bold == b.Bold && a.Italic == b.Italic &&
		math.Abs(a.FontSize-b.FontSize) <= max(0.5, 0.08*min(a.FontSize, b.FontSize))
}

func unionTextRect(a, b domain.RectPt) domain.RectPt {
	x, y := min(a.X, b.X), min(a.Y, b.Y)
	return domain.RectPt{X: x, Y: y, W: max(a.X+a.W, b.X+b.W) - x, H: max(a.Y+a.H, b.Y+b.H) - y}
}

func textLines(spans []textSpan) []textSpan {
	slices.SortStableFunc(spans, func(a, b textSpan) int { return compareTextPosition(a.baseline, b.baseline) })
	lines := make([]textSpan, 0, len(spans))
	for len(spans) > 0 {
		head := spans[0]
		n := 1
		for n < len(spans) && spans[n].baseline-head.baseline <= 0.42*min(head.style.FontSize, spans[n].style.FontSize) {
			n++
		}
		slices.SortStableFunc(spans[:n], func(a, b textSpan) int { return compareTextPosition(a.rect.X, b.rect.X) })
		line := spans[0]
		for _, span := range spans[1:n] {
			gap := span.rect.X - (line.rect.X + line.rect.W)
			if !sameStyle(line.style, span.style) || gap > 2.1*min(line.style.FontSize, span.style.FontSize) {
				lines = append(lines, line)
				line = span
				continue
			}
			if gap > 0.12*line.style.FontSize {
				line.text += " "
			}
			line.text += span.text
			line.rect = unionTextRect(line.rect, span.rect)
		}
		lines = append(lines, line)
		spans = spans[n:]
	}
	return lines
}

func compareTextPosition(a, b float64) int {
	if a < b {
		return -1
	}
	if a > b {
		return 1
	}
	return 0
}

func clusterText(spans []textSpan) []textParagraph {
	bullet := regexp.MustCompile(`^(?:[•\-–—*]|\d+[.)]\s)`)
	var paragraphs []textParagraph
	var active []int
	for _, line := range textLines(spans) {
		closest, best := -1, math.Inf(1)
		active = slices.DeleteFunc(active, func(i int) bool {
			last := paragraphs[i].lines[len(paragraphs[i].lines)-1]
			return line.baseline-last.baseline > 2.2*max(line.style.FontSize, last.style.FontSize)
		})
		if !bullet.MatchString(line.text) {
			for _, i := range active {
				last := paragraphs[i].lines[len(paragraphs[i].lines)-1]
				gap := line.baseline - last.baseline
				overlap := min(last.rect.X+last.rect.W, line.rect.X+line.rect.W) - max(last.rect.X, line.rect.X)
				if gap > 0.42*line.style.FontSize && overlap >= -4 && sameStyle(line.style, last.style) {
					score := gap + math.Abs(last.rect.X-line.rect.X)*0.1
					if score < best {
						closest, best = i, score
					}
				}
			}
		}
		if closest >= 0 {
			paragraphs[closest].lines = append(paragraphs[closest].lines, line)
		} else {
			active = append(active, len(paragraphs))
			paragraphs = append(paragraphs, textParagraph{[]textSpan{line}})
		}
	}
	return paragraphs
}

func (p textParagraph) block(id, pageID string) domain.TextBlock {
	first := p.lines[0]
	block := domain.TextBlock{
		ID: id, PageID: pageID, Rect: first.rect, Style: first.style,
		IsOriginal: true, BackgroundMode: domain.BgAuto,
		OriginalLineRects: make([]domain.RectPt, len(p.lines)),
	}
	text := make([]string, len(p.lines))
	for i, line := range p.lines {
		text[i] = line.text
		block.Rect = unionTextRect(block.Rect, line.rect)
		block.OriginalLineRects[i] = line.rect
	}
	if len(p.lines) > 1 {
		last := p.lines[len(p.lines)-1]
		block.Style.LineHeight = max(1, (last.baseline-first.baseline)/float64(len(p.lines)-1)/first.style.FontSize)
		if math.Abs(first.rect.X-last.rect.X) > 2 {
			switch {
			case math.Abs(first.rect.X+first.rect.W-last.rect.X-last.rect.W) <= 2:
				block.Style.Alignment = "right"
			case math.Abs(first.rect.X+first.rect.W/2-last.rect.X-last.rect.W/2) <= 2:
				block.Style.Alignment = "center"
			}
		}
	}
	block.Text = strings.Join(text, " ")
	block.Rect.W += max(1.5, 0.1*block.Style.FontSize)
	return block
}

func rotateTextRect(r domain.RectPt, width, height float64, angle int) domain.RectPt {
	switch angle {
	case 90:
		return domain.RectPt{X: height - r.Y - r.H, Y: r.X, W: r.H, H: r.W}
	case 180:
		return domain.RectPt{X: width - r.X - r.W, Y: height - r.Y - r.H, W: r.W, H: r.H}
	case 270:
		return domain.RectPt{X: r.Y, Y: width - r.X - r.W, W: r.H, H: r.W}
	default:
		return r
	}
}
