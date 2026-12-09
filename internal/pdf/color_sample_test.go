package pdf

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"testing"

	"Folio_V2/internal/pdf/testutil"
)

func TestBackgroundUsesQuantizedMode(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 20, 20))
	fill := func(rect image.Rectangle, value color.RGBA) {
		draw.Draw(img, rect, image.NewUniform(value), image.Point{}, draw.Src)
	}
	fill(img.Bounds(), color.RGBA{128, 80, 48, 255})
	fill(image.Rect(0, 10, 20, 20), color.RGBA{132, 84, 52, 255})
	fill(image.Rect(0, 0, 7, 1), color.RGBA{225, 228, 230, 255})
	fill(image.Rect(1, 1, 19, 19), color.RGBA{0, 0, 0, 255})
	got := sampleBackground(img, img.Bounds())
	if got.R < 128 || got.R > 132 || got.G < 80 || got.G > 84 || got.B < 48 || got.B > 52 {
		t.Fatalf("wrong modal color: %v", got)
	}
}

func TestInkUsesHighContrastAndLuminanceFallback(t *testing.T) {
	bg := color.RGBA{240, 240, 240, 255}
	img := image.NewRGBA(image.Rect(0, 0, 10, 10))
	draw.Draw(img, img.Bounds(), image.NewUniform(bg), image.Point{}, draw.Src)
	ink := color.RGBA{18, 30, 55, 255}
	img.SetRGBA(3, 5, ink)
	img.SetRGBA(4, 5, color.RGBA{150, 150, 155, 255})
	if got := sampleInk(img, []image.Rectangle{img.Bounds()}, bg); got != ink {
		t.Fatalf("expected true ink, got %v", got)
	}
	if got := sampleInk(img, nil, bg); got != (color.RGBA{0, 0, 0, 255}) {
		t.Fatalf("light fallback: %v", got)
	}
	if got := sampleInk(img, nil, ink); got != (color.RGBA{255, 255, 255, 255}) {
		t.Fatalf("dark fallback: %v", got)
	}
}

type sampledFixtureRenderer struct{ renders int }

func (r *sampledFixtureRenderer) Render(_ context.Context, _ *bytes.Reader, _, _, _ int) ([]byte, error) {
	r.renders++
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.SetRGBA(1, 1, color.RGBA{12, 34, 56, 255})
	var result bytes.Buffer
	err := png.Encode(&result, img)
	return result.Bytes(), err
}

func TestSamplePageColorUsesPagePointsAndCachesRaster(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	renderer := &sampledFixtureRenderer{}
	service := NewService(renderer)
	doc, err := service.open(ctx, "Fixture.pdf", testutil.Document(t))
	if err != nil {
		t.Fatal(err)
	}
	sampler := &ColorSampler{}
	for range 2 {
		got, err := service.SamplePageColor(sampler, doc.ID, 0, 460, 600)
		if err != nil || got != "#0C2238" {
			t.Fatalf("eyedropper: %q, %v", got, err)
		}
	}
	if renderer.renders != 1 {
		t.Fatalf("expected a single raster, got %d", renderer.renders)
	}
	if _, err := service.SamplePageColor(sampler, doc.ID, 0, math.NaN(), 0); err == nil {
		t.Fatal("expected invalid eyedropper position to fail")
	}
}
