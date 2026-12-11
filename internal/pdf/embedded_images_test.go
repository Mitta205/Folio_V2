package pdf

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"strings"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"
)

func TestEmbeddedImagesMoveExportAndPreviewEC01EC02EC10(t *testing.T) {
	data := testutil.Images(t)
	before := bytes.Clone(data)
	renderer := exportRenderer(t)
	service := NewService(renderer)
	doc, err := service.open(t.Context(), "images.pdf", data)
	if err != nil {
		t.Fatal(err)
	}
	pages, err := service.EmbeddedImages(doc.ID, []string{"A", "B"})
	if err != nil || len(pages) != 2 || len(pages[0]) != 0 || len(pages[1]) != 4 {
		t.Fatalf("expected separate image occurrences: %+v, %v", pages, err)
	}
	for i, want := range []domain.RectPt{{X: 80, Y: 295, W: 50, H: 35}, {X: 172, Y: 292, W: 40, H: 30},
		{X: 222, Y: 292, W: 40, H: 30}, {X: 280, Y: 310, W: 20, H: 20}} {
		if got := pages[1][i]; got.Rect != want || len(got.Points) != 4 {
			t.Errorf("image %d: %+v, want %+v", i, got, want)
		}
	}
	moved := pages[1][1]
	moved.Rect.X, moved.Rect.Y = 25, 55
	inline := pages[1][3]
	inline.Rect.X, inline.Rect.Y = 82, 55
	refs := []domain.PageRef{{ID: "B", SourceID: "source", Index: 1}}
	state := domain.DocumentState{Pages: refs, Overlays: []domain.Overlay{moved, inline}}
	exported := exportForTest(t, state, refs, map[string][]byte{"source": data})
	preview, err := imagePreviewPDF(t.Context(), data, 1, state.Overlays)
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, preview)
	checkImageMovePixels(t, renderExport(t, renderer, exported, 0, 360, 700))
	checkImageMovePixels(t, renderExport(t, renderer, preview, 1, 360, 700))
	if _, err := service.RenderPage(doc.ID, 1, 1, .4, 1, moved, inline); err != nil {
		t.Fatal(err)
	}
	if _, err := service.EmbeddedImages("expired", nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation for an expired preview, got %v", err)
	}
	if _, err := imagePreviewPDF(t.Context(), []byte("corrupt"), 0, state.Overlays); err == nil {
		t.Fatal("expected corrupt input to fail")
	}
	if !bytes.Equal(data, before) {
		t.Fatal("an image move changed the source bytes")
	}
}

func checkImageMovePixels(t *testing.T, raster image.Image) {
	t.Helper()
	green := color.NRGBA{R: 12, G: 220, B: 44, A: 255}
	white := color.NRGBA{255, 255, 255, 255}
	for _, point := range []struct {
		x, y int
		want color.NRGBA
	}{{30, 60, green}, {180, 300, white}, {230, 300, green}, {90, 300, green},
		{90, 60, color.NRGBA{0, 255, 0, 255}}, {285, 315, white}} {
		if got := color.NRGBAModel.Convert(raster.At(point.x, point.y)); got != point.want {
			t.Errorf("pixel (%d, %d) = %v, want %v", point.x, point.y, got, point.want)
		}
	}
}

func TestEmbeddedImageRotationAndDeletionEC11(t *testing.T) {
	data := testutil.Images(t)
	service := NewService(nil)
	for _, step := range []struct {
		angle int
		x, y  float64
	}{{0, 80, 295}, {90, 370, 80}, {180, 230, 370}, {270, 295, 230}} {
		ref := domain.PageRef{ID: "B", SourceID: "source", Index: 1, Rotation: step.angle}
		state := domain.DocumentState{Pages: []domain.PageRef{ref}}
		sources := map[string][]byte{"source": data}
		preview, err := service.OpenPages(t.Context(), state, sources)
		if err != nil {
			t.Fatal(err)
		}
		images, err := service.EmbeddedImages(preview.ID, []string{ref.ID})
		if err != nil || len(images) != 1 || len(images[0]) != 4 {
			t.Fatalf("rotation %d: %+v, %v", step.angle, images, err)
		}
		entry := images[0][0]
		if entry.Rect.X != step.x || entry.Rect.Y != step.y {
			t.Errorf("rotation %d: got %+v", step.angle, entry.Rect)
		}
		entry.Hidden = true
		state.Overlays = []domain.Overlay{entry}
		if content := exportContent(t, exportForTest(t, state, state.Pages, sources), 1); strings.Contains(content, "50 0 0 35 100 400 cm /Image Do") {
			t.Errorf("rotation %d: deleted image still appears in the page operators", step.angle)
		}
	}
}
