package pdf

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"sync"

	"Folio_V2/internal/domain"
)

type sampledPage struct {
	image image.Image
	size  domain.PageDescriptor
}

// ColorSampler keeps the latest raster so repeated eyedropper reads are cheap.
type ColorSampler struct {
	mu    sync.Mutex
	id    string
	index int
	last  *sampledPage
}

func (s *Service) textSource(id string, index int) (*source, error) {
	src := s.sources.get(id)
	if src == nil || src.ctx.Err() != nil {
		return nil, context.Canceled
	}
	if index < 0 || index >= len(src.document.Pages) {
		return nil, fmt.Errorf("invalid text page")
	}
	return src, nil
}

func (c *ColorSampler) page(service *Service, id string, index int) (*sampledPage, error) {
	src, err := service.textSource(id, index)
	if err != nil {
		return nil, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := src.ctx.Err(); err != nil {
		return nil, err
	}
	if c.last != nil && c.id == id && c.index == index {
		return c.last, nil
	}
	size := src.document.Pages[index]
	width, height := previewSize(size, 1, 2)
	data, err := service.renderer.Render(src.ctx, bytes.NewReader(src.data), index, width, height)
	if err != nil {
		return nil, fmt.Errorf("render page for color sampling: %w", err)
	}
	pixels, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("decode page raster for color sampling: %w", err)
	}
	page := &sampledPage{image: pixels, size: size}
	c.last, c.id, c.index = page, id, index
	return page, src.ctx.Err()
}

func (s *Service) SamplePageColor(sampler *ColorSampler, id string, index int, x, y float64) (string, error) {
	if math.IsNaN(x) || math.IsNaN(y) || math.IsInf(x, 0) || math.IsInf(y, 0) {
		return "", fmt.Errorf("invalid eyedropper position")
	}
	page, err := sampler.page(s, id, index)
	if err != nil {
		return "", err
	}
	b := page.image.Bounds()
	point := page.point(x, y)
	point.X = min(max(point.X, b.Min.X), b.Max.X-1)
	point.Y = min(max(point.Y, b.Min.Y), b.Max.Y-1)
	return rgbHex(pixel(page.image, point.X, point.Y)), nil
}

func (p *sampledPage) point(x, y float64) image.Point {
	b := p.image.Bounds()
	return image.Pt(b.Min.X+int(math.Floor(x/p.size.WidthPt*float64(b.Dx()))),
		b.Min.Y+int(math.Floor(y/p.size.HeightPt*float64(b.Dy()))))
}

func (p *sampledPage) pixelRect(r domain.RectPt) image.Rectangle {
	lo, hi := p.point(r.X, r.Y), p.point(r.X+r.W, r.Y+r.H)
	return image.Rect(lo.X, lo.Y, hi.X+1, hi.Y+1).Intersect(p.image.Bounds())
}

func (p *sampledPage) blockColors(rect domain.RectPt, lines []domain.RectPt) (background, ink string) {
	outer := p.pixelRect(domain.RectPt{X: rect.X - 1.5, Y: rect.Y - 1.5, W: rect.W + 3, H: rect.H + 3})
	bg := sampleBackground(p.image, outer)
	rules := make([]image.Rectangle, len(lines))
	for i, line := range lines {
		rules[i] = p.pixelRect(line)
	}
	return rgbHex(bg), rgbHex(sampleInk(p.image, rules, bg))
}

type rgbSum struct{ r, g, b, count uint64 }

func (s *rgbSum) add(c color.RGBA) {
	s.r += uint64(c.R)
	s.g += uint64(c.G)
	s.b += uint64(c.B)
	s.count++
}

func (s rgbSum) mean() color.RGBA {
	return color.RGBA{R: uint8(s.r / s.count), G: uint8(s.g / s.count), B: uint8(s.b / s.count), A: 255}
}

func pixel(img image.Image, x, y int) color.RGBA {
	r, g, b, a := img.At(x, y).RGBA()
	paper := 0xffff - a
	return color.RGBA{R: uint8((r + paper) >> 8), G: uint8((g + paper) >> 8), B: uint8((b + paper) >> 8), A: 255}
}

func sampleBackground(img image.Image, rect image.Rectangle) color.RGBA {
	rect = rect.Intersect(img.Bounds())
	if rect.Empty() {
		return color.RGBA{255, 255, 255, 255}
	}
	buckets := make(map[uint16]rgbSum)
	var best uint16
	add := func(x, y int) {
		c := pixel(img, x, y)
		key := uint16(c.R>>3)<<10 | uint16(c.G>>3)<<5 | uint16(c.B>>3)
		bucket := buckets[key]
		bucket.add(c)
		buckets[key] = bucket
		if bucket.count > buckets[best].count {
			best = key
		}
	}
	for x := rect.Min.X; x < rect.Max.X; x++ {
		add(x, rect.Min.Y)
		add(x, rect.Max.Y-1)
	}
	for y := rect.Min.Y + 1; y < rect.Max.Y-1; y++ {
		add(rect.Min.X, y)
		add(rect.Max.X-1, y)
	}
	return buckets[best].mean()
}

func sampleInk(img image.Image, rects []image.Rectangle, bg color.RGBA) color.RGBA {
	visit := func(apply func(color.RGBA)) {
		for _, rect := range rects {
			rect = rect.Intersect(img.Bounds())
			for y := rect.Min.Y; y < rect.Max.Y; y++ {
				for x := rect.Min.X; x < rect.Max.X; x++ {
					apply(pixel(img, x, y))
				}
			}
		}
	}
	var maximum float64
	visit(func(c color.RGBA) { maximum = max(maximum, colorDistanceSquared(c, bg)) })
	if maximum < 24*24 {
		return contrastInk(bg)
	}
	var sum rgbSum
	visit(func(c color.RGBA) {
		if colorDistanceSquared(c, bg) >= maximum*0.84*0.84 {
			sum.add(c)
		}
	})
	return sum.mean()
}

func colorDistanceSquared(a, b color.RGBA) float64 {
	r, g, b2 := float64(a.R)-float64(b.R), float64(a.G)-float64(b.G), float64(a.B)-float64(b.B)
	return r*r + g*g + b2*b2
}

func contrastInk(bg color.RGBA) color.RGBA {
	if 0.2126*float64(bg.R)+0.7152*float64(bg.G)+0.0722*float64(bg.B) >= 128 {
		return color.RGBA{0, 0, 0, 255}
	}
	return color.RGBA{255, 255, 255, 255}
}

func rgbHex(c color.RGBA) string {
	return fmt.Sprintf("#%02X%02X%02X", c.R, c.G, c.B)
}
