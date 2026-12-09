package pdf

import (
	"bytes"
	"encoding/base64"
	"image"
	_ "image/jpeg"
	"image/png"
	"math"
	"strconv"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
	_ "golang.org/x/image/webp"
)

func (p *exportCanvas) drawOverlay(o domain.Overlay, number int) error {
	if err := p.Err(); err != nil {
		return err
	}
	if o.Kind == "image" || o.Kind == "signature" {
		return p.drawAsset(o)
	}
	p.write("q\n")
	p.color(o.Color, "RG")
	p.write("%.6f w 1 j\n", o.Width)
	p.color(o.Fill, "rg")
	multiply := o.Kind == "highlight" || o.Kind == "marker"
	if err := p.opacity(o.Opacity, multiply); err != nil {
		return err
	}
	switch {
	case len(o.Points) > 0:
		p.drawPath(o)
	case o.Kind == "note":
		if err := p.drawNote(o, number); err != nil {
			return err
		}
	default:
		p.drawShape(o)
	}
	p.write("Q\n")
	return nil
}

func (p *exportCanvas) opacity(value float64, multiply bool) error {
	if value == 1 && !multiply {
		return nil
	}
	dict := types.Dict{"Type": types.Name("ExtGState"), "CA": types.Float(value), "ca": types.Float(value)}
	if multiply {
		dict["BM"] = types.Name("Multiply")
	}
	name, err := p.resource("ExtGState", dict)
	if err == nil {
		p.write("/%s gs\n", name)
	}
	return err
}

func (p *exportCanvas) drawPath(o domain.Overlay) {
	first := o.Points[0]
	if o.Kind == "marker" {
		p.write("2 J\n")
	} else {
		p.write("1 J\n")
	}
	if len(o.Points) == 1 {
		p.color(o.Color, "rg")
		p.ellipse(first.X, first.Y, o.Width/2, o.Width/2)
		p.write("f\n")
		return
	}
	p.write("%.6f %.6f m\n", first.X, first.Y)
	for _, point := range o.Points[1:] {
		p.write("%.6f %.6f l\n", point.X, point.Y)
	}
	if o.Kind == "arrow" {
		last := o.Points[len(o.Points)-1]
		angle := math.Atan2(last.Y-first.Y, last.X-first.X)
		length := max(8, o.Width*4)
		a := angle + math.Pi*0.83
		b := angle - math.Pi*0.83
		p.write("%.6f %.6f m %.6f %.6f l %.6f %.6f l\n",
			last.X+length*math.Cos(a), last.Y+length*math.Sin(a), last.X, last.Y,
			last.X+length*math.Cos(b), last.Y+length*math.Sin(b))
	}
	p.write("S\n")
}

func (p *exportCanvas) drawShape(o domain.Overlay) {
	w, h := p.localRect(o.Rect, o.Angle)
	switch o.Kind {
	case "highlight":
		p.color(o.Color, "rg")
		p.write("0 0 %.6f %.6f re f\n", w, h)
		return
	case "underline":
		p.rule(0, h, w)
		return
	case "strike":
		p.rule(0, h/2, w)
		return
	case "ellipse":
		p.ellipse(w/2, h/2, w/2, h/2)
	case "rounded":
		p.roundedRect(w, h)
	case "triangle":
		p.write("%.6f 0 m %.6f %.6f l 0 %.6f l h\n", w/2, w, h, h)
	default:
		p.write("0 0 %.6f %.6f re\n", w, h)
	}
	if o.Fill == "" {
		p.write("S\n")
	} else {
		p.write("B\n")
	}
}

const curveFactor = 0.5522847498307936

func (p *exportCanvas) ellipse(x, y, rx, ry float64) {
	dx, dy := rx*curveFactor, ry*curveFactor
	p.write("%.6f %.6f m\n", x+rx, y)
	p.curve(x+rx, y+dy, x+dx, y+ry, x, y+ry)
	p.curve(x-dx, y+ry, x-rx, y+dy, x-rx, y)
	p.curve(x-rx, y-dy, x-dx, y-ry, x, y-ry)
	p.curve(x+dx, y-ry, x+rx, y-dy, x+rx, y)
	p.write("h\n")
}

func (p *exportCanvas) roundedRect(w, h float64) {
	r := min(8, w/2, h/2)
	d := r * (1 - curveFactor)
	p.write("%.6f 0 m %.6f 0 l\n", r, w-r)
	p.curve(w-d, 0, w, d, w, r)
	p.write("%.6f %.6f l\n", w, h-r)
	p.curve(w, h-d, w-d, h, w-r, h)
	p.write("%.6f %.6f l\n", r, h)
	p.curve(d, h, 0, h-d, 0, h-r)
	p.write("0 %.6f l\n", r)
	p.curve(0, d, d, 0, r, 0)
	p.write("h\n")
}

func (p *exportCanvas) curve(ax, ay, bx, by, x, y float64) {
	p.write("%.6f %.6f %.6f %.6f %.6f %.6f c\n", ax, ay, bx, by, x, y)
}

func (p *exportCanvas) drawNote(o domain.Overlay, number int) error {
	x, y := o.Rect.X, o.Rect.Y
	label := strconv.Itoa(number)
	radius := max(10, float64(len(label))*4)
	p.color(o.Color, "rg")
	p.ellipse(x, y, radius, 10)
	p.write("f\n")
	style := domain.TextStyle{Font: "Helvetica", Bold: true, FontSize: 9, LineHeight: 1.1, Alignment: "center", Ink: "#FFFFFF"}
	err := p.drawText(domain.TextBlock{IsModified: true, Text: label, Style: style, Rect: domain.RectPt{X: x - radius, Y: y - 4.5, W: 2 * radius, H: 10}})
	if err != nil || strings.TrimSpace(o.Text) == "" {
		return err
	}
	style.Bold, style.Alignment, style.Ink = false, "left", o.Color
	return p.drawText(domain.TextBlock{IsModified: true, Text: o.Text, Style: style, Rect: domain.RectPt{X: x + radius + 4, Y: y - 5, W: 120, H: 100}})
}

func normaliseAsset(url string) []byte {
	header, encoded, ok := strings.Cut(url, ",")
	if !ok || !strings.HasPrefix(header, "data:image/") || !strings.HasSuffix(header, ";base64") || len(encoded) > 24<<20 {
		return nil
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil
	}
	size, kind, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || size.Width <= 0 || size.Height <= 0 || int64(size.Width)*int64(size.Height) > 25_000_000 {
		return nil
	}
	pixels, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil
	}
	if kind == "png" || kind == "jpeg" {
		return data
	}
	var output bytes.Buffer
	if err := png.Encode(&output, pixels); err != nil {
		return nil
	}
	return output.Bytes()
}

func (p *exportCanvas) drawAsset(o domain.Overlay) error {
	data := normaliseAsset(o.Asset)
	if data == nil {
		return nil
	}
	imageRef, _, _, err := model.CreateImageResource(p.doc.XRefTable, bytes.NewReader(data))
	if err != nil {
		// A decoder may accept variants that the PDF image importer cannot embed.
		return nil
	}
	id, err := p.resource("XObject", *imageRef)
	if err != nil {
		return err
	}
	p.write("q\n")
	w, h := p.localRect(o.Rect, o.Angle)
	if err := p.opacity(o.Opacity, false); err != nil {
		return err
	}
	p.write("%.6f 0 0 %.6f 0 %.6f cm /%s Do Q\n", w, -h, h, id)
	return nil
}
