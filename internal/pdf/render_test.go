package pdf

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"math"
	"strings"
	"testing"
	"time"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"
)

type stubRenderer func(context.Context, *bytes.Reader, int, int, int) ([]byte, error)

func (stub stubRenderer) Render(ctx context.Context, data *bytes.Reader, index, width, height int) ([]byte, error) {
	return stub(ctx, data, index, width, height)
}

func TestPDFiumRendererProducesPNGAndRecoversAfterCancellation(t *testing.T) {
	renderer, err := NewPDFiumRenderer()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := renderer.Close(); err != nil {
			t.Error(err)
		}
	})

	data := testutil.Document(t)
	check := func() {
		t.Helper()
		encoded, err := renderer.Render(context.Background(), bytes.NewReader(data), 0, 306, 396)
		if err != nil {
			t.Fatal(err)
		}
		page, err := png.Decode(bytes.NewReader(encoded))
		if err != nil {
			t.Fatal(err)
		}
		if page.Bounds() != image.Rect(0, 0, 306, 396) {
			t.Fatalf("unexpected raster bounds: %v", page.Bounds())
		}
		r, g, b, a := page.At(40, 71).RGBA()
		if r <= 0x9000 || g >= 0x5000 || b >= 0x5000 || a != 0xffff {
			t.Fatalf("expected colored PDF content, got %04x %04x %04x %04x", r, g, b, a)
		}
	}
	check()
	for range 6 {
		ctx, cancel := context.WithTimeout(context.Background(), time.Millisecond)
		_, err := renderer.Render(ctx, bytes.NewReader(data), 0, 3000, 3900)
		cancel()
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("expected rasterization deadline, got %v", err)
		}
	}
	check()
}

func TestRenderPageCancelsSupersededAndOutOfOrderRequests(t *testing.T) {
	started := make(chan struct{})
	service := NewService(stubRenderer(func(ctx context.Context, _ *bytes.Reader, _, width, _ int) ([]byte, error) {
		if width == 612 {
			close(started)
			<-ctx.Done()
			return nil, ctx.Err()
		}
		return []byte("preview"), ctx.Err()
	}))
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	doc, err := service.open(ctx, "fixture.pdf", testutil.Document(t))
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		_, err := service.RenderPage(doc.ID, 0, 1, 1, 1)
		done <- err
	}()
	select {
	case <-started:
	case <-ctx.Done():
		t.Fatal("first render did not start")
	}

	preview, err := service.RenderPage(doc.ID, 0, 2, 1.15, 2)
	if err != nil || !strings.HasPrefix(preview, "data:image/png;base64,") {
		t.Fatalf("second render: preview=%q, error=%v", preview, err)
	}
	select {
	case err := <-done:
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("superseded render returned %v", err)
		}
	case <-ctx.Done():
		t.Fatal("superseded render did not exit")
	}

	service.CancelRender(doc.ID, 0, 3)
	if _, err := service.RenderPage(doc.ID, 0, 3, 1, 1); !errors.Is(err, context.Canceled) {
		t.Fatalf("early cancellation did not discard request: %v", err)
	}
	service.CancelRender(doc.ID, 0, 2)
	if _, err := service.RenderPage(doc.ID, 0, 4, 1.15, 2); err != nil {
		t.Fatalf("stale cancellation blocked the new preview: %v", err)
	}
	for _, index := range []int{-1, len(doc.Pages)} {
		if _, err := service.RenderPage(doc.ID, index, 5, 1.15, 2); err == nil {
			t.Fatalf("accepted invalid page index %d", index)
		}
	}
	if _, err := service.RenderPage(doc.ID, 0, 5, math.NaN(), 2); err == nil {
		t.Fatal("accepted invalid zoom")
	}
}

func TestPreviewSizeClampsZoomDPRAndLargePages(t *testing.T) {
	page := domain.PageDescriptor{WidthPt: 600, HeightPt: 800}
	if w, h := previewSize(page, 5, 4); w != 3000 || h != 4000 {
		t.Fatalf("maximum preview: got %d × %d", w, h)
	}
	if w, h := previewSize(page, 0, .5); w != 240 || h != 320 {
		t.Fatalf("minimum preview: got %d × %d", w, h)
	}
	if w, h := previewSize(domain.PageDescriptor{WidthPt: 20000, HeightPt: 10000}, 2.5, 2); w > 8192 || w*h > 16_010_000 {
		t.Fatalf("large preview exceeds memory budget: %d × %d", w, h)
	}
}
