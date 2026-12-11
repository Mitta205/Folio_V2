package pdf

import (
	"fmt"
	"strconv"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/font"
	fontdict "github.com/pdfcpu/pdfcpu/pkg/pdfcpu/font"
	"golang.org/x/text/encoding/charmap"
)

func (p *exportCanvas) color(hex, operator string) {
	value, _ := strconv.ParseUint(strings.TrimPrefix(hex, "#"), 16, 24)
	p.write("%.6f %.6f %.6f %s\n", float64(value>>16&255)/255, float64(value>>8&255)/255, float64(value&255)/255, operator)
}

func (p *exportCanvas) maskText(block domain.TextBlock) {
	if !block.IsModified {
		return
	}
	ink := block.Background
	if ink == "" {
		ink = "#FFFFFF"
	}
	p.write("q\n")
	p.color(ink, "rg")
	var original domain.RectPt
	for i, r := range block.OriginalLineRects {
		p.write("%.6f %.6f %.6f %.6f re f\n", r.X-1.5, r.Y-1.5, r.W+3, r.H+3)
		if i == 0 {
			original = r
		} else {
			original = unionTextRect(original, r)
		}
	}
	if block.Text != "" && (block.BackgroundMode == domain.BgCustom ||
		block.BackgroundMode == domain.BgAuto && needsDestinationMask(block, original)) {
		if block.BackgroundMode == domain.BgCustom {
			p.color(block.BackgroundCustom, "rg")
		}
		r := block.Rect
		p.write("%.6f %.6f %.6f %.6f re f\n", r.X, r.Y, r.W, r.H)
	}
	if block.Text != "" && block.BorderWidth > 0 {
		r := block.Rect
		width := min(block.BorderWidth, r.W, r.H)
		p.color(block.BorderColor, "RG")
		p.write("%.6f w %.6f %.6f %.6f %.6f re S\n", width, r.X+width/2, r.Y+width/2, r.W-width, r.H-width)
	}
	p.write("Q\n")
}

func needsDestinationMask(block domain.TextBlock, original domain.RectPt) bool {
	if !block.IsOriginal {
		return true
	}
	if block.Text == "" || len(block.OriginalLineRects) == 0 {
		return false
	}
	padding := max(1.5, 0.1*block.Style.FontSize)
	if block.Angle%180 != 0 {
		return block.Rect.X < original.X-0.1 || block.Rect.X > original.X+0.1 ||
			block.Rect.Y < original.Y-padding-0.1 || block.Rect.Y > original.Y+0.1 ||
			block.Rect.H > original.H+padding+0.1
	}
	return block.Rect.X < original.X-padding-0.1 || block.Rect.X > original.X+0.1 ||
		block.Rect.Y < original.Y-0.1 || block.Rect.Y > original.Y+0.1 ||
		block.Rect.W > original.W+padding+0.1
}

func winAnsi(text string) string {
	var out strings.Builder
	for _, r := range text {
		switch r {
		case '‘', '’':
			r = '\''
		case '“', '”':
			r = '"'
		case '–', '—':
			r = '-'
		case '…':
			out.WriteString("...")
			continue
		case '\u00a0', '\t':
			r = ' '
		case '\n':
			out.WriteByte('\n')
			continue
		}
		if code, ok := charmap.Windows1252.EncodeRune(r); ok && code >= 32 && code != 127 {
			out.WriteByte(code)
		}
	}
	return out.String()
}

func coreExportFont(style domain.TextStyle) string {
	name := strings.ToLower(style.Font)
	bold := style.Bold || strings.Contains(name, "bold")
	italic := style.Italic || strings.Contains(name, "italic") || strings.Contains(name, "oblique")
	family := "Helvetica"
	switch {
	case strings.Contains(name, "courier"), strings.Contains(name, "mono"):
		family = "Courier"
	case strings.Contains(name, "times"), strings.Contains(name, "serif"):
		family = "Times"
	}
	switch {
	case family == "Times" && !bold && !italic:
		return "Times-Roman"
	case family == "Times" && bold && italic:
		return "Times-BoldItalic"
	case family == "Times" && italic:
		return "Times-Italic"
	case bold && italic:
		return family + "-BoldOblique"
	case italic:
		return family + "-Oblique"
	case bold:
		return family + "-Bold"
	}
	return family
}

type textMetrics struct {
	style  domain.TextStyle
	widths [256]float64
}

func (p *exportCanvas) textFont(style domain.TextStyle) (string, textMetrics, error) {
	name := coreExportFont(style)
	ref, err := fontdict.CoreFontDict(p.doc.XRefTable, name)
	if err != nil {
		return "", textMetrics{}, err
	}
	resource, err := p.resource("Font", *ref)
	metrics := textMetrics{style: style}
	if err != nil {
		return "", metrics, err
	}
	for i := 32; i < len(metrics.widths); i++ {
		w, err := font.CharWidth(p.Context, name, rune(i))
		if err != nil {
			return "", metrics, err
		}
		metrics.widths[i] = float64(w)*style.FontSize/1000 + style.LetterSpacing
	}
	return resource, metrics, nil
}

type exportLine struct {
	value string
	width float64
	wrap  bool
}

func (m textMetrics) lines(text string, limit float64) []exportLine {
	var result []exportLine
	for _, paragraph := range strings.Split(text, "\n") {
		if paragraph == "" {
			result = append(result, exportLine{})
			continue
		}
		for len(paragraph) > 0 {
			length, width, breaking := 0, 0.0, 0
			for length < len(paragraph) {
				next := m.widths[paragraph[length]]
				if length > 0 && width+next-m.style.LetterSpacing > limit {
					break
				}
				if paragraph[length] == ' ' && length > 0 {
					breaking = length
				}
				width += next
				length++
			}
			if length < len(paragraph) && breaking > 0 && paragraph[length] != ' ' {
				length = breaking
			}
			value := strings.TrimRight(paragraph[:length], " ")
			paragraph = strings.TrimLeft(paragraph[length:], " ")
			width = 0
			for i := 0; i < len(value); i++ {
				width += m.widths[value[i]]
			}
			result = append(result, exportLine{value, max(0, width-m.style.LetterSpacing), paragraph != ""})
		}
	}
	return result
}

func (p *exportCanvas) drawText(block domain.TextBlock) error {
	if !block.IsModified || block.Text == "" {
		return nil
	}
	style := block.Style
	id, metrics, err := p.textFont(style)
	if err != nil {
		return fmt.Errorf("prepare text font: %w", err)
	}
	p.write("q\n")
	w, _ := p.localRect(block.Rect, block.Angle)
	p.color(style.Ink, "rg")
	p.color(style.Ink, "RG")
	height := style.FontSize * style.LineHeight
	baseline := (height-style.FontSize)/2 + 0.8*style.FontSize
	for i, line := range metrics.lines(winAnsi(strings.ReplaceAll(block.Text, "\r\n", "\n")), w) {
		if err := p.Err(); err != nil {
			return err
		}
		p.drawLine(id, style, line, w, baseline+float64(i)*height)
	}
	p.write("Q\n")
	return nil
}

func (p *exportCanvas) drawLine(fontID string, style domain.TextStyle, line exportLine, width, baseline float64) {
	if line.value == "" {
		return
	}
	x, spacing := 0.0, 0.0
	switch style.Alignment {
	case "center":
		x = (width - line.width) / 2
	case "right":
		x = width - line.width
	case "justify":
		if spaces := strings.Count(line.value, " "); spaces > 0 && line.wrap {
			spacing = max(0, width-line.width) / float64(spaces)
			line.width = width
		}
	}
	mode := 0
	if style.OpticalStroke > 0 {
		mode = 2
		p.write("%.6f w 1 j\n", style.OpticalStroke)
	}
	p.write("BT /%s %.6f Tf %d Tr %.6f Tc %.6f Tw 1 0 0 -1 %.6f %.6f Tm <%x> Tj ET\n",
		fontID, style.FontSize, mode, style.LetterSpacing, spacing, x, baseline, line.value)
	p.write("%.6f w\n", max(0.5, style.FontSize/16))
	if style.Underline {
		p.rule(x, baseline+style.FontSize*0.1, line.width)
	}
	if style.Strike {
		p.rule(x, baseline-style.FontSize*0.3, line.width)
	}
}

func (p *exportCanvas) rule(x, y, width float64) {
	p.write("%.6f %.6f m %.6f %.6f l S\n", x, y, x+width, y)
}
