package pdf

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image/png"
	"io"
	"math"
	"sync"

	"Folio_V2/internal/domain"

	"github.com/klippa-app/go-pdfium"
	"github.com/klippa-app/go-pdfium/enums"
	"github.com/klippa-app/go-pdfium/requests"
	"github.com/klippa-app/go-pdfium/webassembly"
	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
	"github.com/tetratelabs/wazero/experimental"
)

// PageRenderer rasterizes a zero-based page into a complete PNG.
type PageRenderer interface {
	Render(ctx context.Context, data *bytes.Reader, index, width, height int) ([]byte, error)
}

type PDFiumRenderer struct {
	mu   sync.RWMutex
	pool pdfium.Pool
}

func NewPDFiumRenderer() (*PDFiumRenderer, error) {
	pool, err := webassembly.Init(webassembly.Config{
		MaxTotal: 2,
		Stdout:   io.Discard,
		Stderr:   io.Discard,
		FSConfig: wazero.NewFSConfig(),
		RuntimeConfig: wazero.NewRuntimeConfigInterpreter().
			WithCoreFeatures(api.CoreFeaturesV2 | experimental.CoreFeaturesExceptionHandling).
			WithCloseOnContextDone(true),
	})
	if err != nil {
		return nil, fmt.Errorf("initialize PDFium: %w", err)
	}
	return &PDFiumRenderer{pool: pool}, nil
}

func (r *PDFiumRenderer) Close() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.pool.Close(); err != nil {
		return fmt.Errorf("close PDFium: %w", err)
	}
	return nil
}

func (r *PDFiumRenderer) Render(ctx context.Context, data *bytes.Reader, index, width, height int) (_ []byte, err error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	r.mu.RLock()
	defer r.mu.RUnlock()

	instance, err := r.pool.GetInstanceWithContext(ctx)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, fmt.Errorf("acquire PDFium worker: %w", err)
	}
	terminated := make(chan error, 1)
	stop := context.AfterFunc(ctx, func() {
		terminated <- instance.Kill()
	})
	defer func() {
		if stop() {
			if closeErr := instance.Close(); closeErr != nil {
				err = errors.Join(err, fmt.Errorf("release PDFium worker: %w", closeErr))
			}
			return
		}
		if killErr := <-terminated; killErr != nil {
			err = errors.Join(ctx.Err(), fmt.Errorf("terminate PDFium worker: %w", killErr))
			return
		}
		err = ctx.Err()
	}()

	return renderPNG(ctx, instance, data, index, width, height)
}

func renderPNG(ctx context.Context, instance pdfium.Pdfium, data *bytes.Reader, index, width, height int) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	document, err := instance.OpenDocument(&requests.OpenDocument{
		FileReader: data, FileReaderSize: data.Size(),
	})
	if err != nil {
		return nil, fmt.Errorf("open PDF for preview: %w", err)
	}
	// The worker owns the document and closes it when returned or terminated.
	result, err := instance.RenderToFile(&requests.RenderToFile{
		RenderPageInPixels: &requests.RenderPageInPixels{
			Page: requests.Page{ByIndex: &requests.PageByIndex{
				Document: document.Document,
				Index:    index,
			}},
			Width: width, Height: height,
			RenderFlags: enums.FPDF_RENDER_FLAG_ANNOT,
			RenderForm:  true,
		},
		OutputFormat:        requests.RenderToFileOutputFormatPNG,
		OutputTarget:        requests.RenderToFileOutputTargetBytes,
		PNGCompressionLevel: png.BestSpeed,
	})
	if err != nil {
		return nil, fmt.Errorf("rasterize PDF page %d: %w", index+1, err)
	}
	return *result.ImageBytes, ctx.Err()
}

type renderJob struct {
	token  int
	cancel context.CancelFunc
}

func (s *source) beginRender(index, token int) (context.Context, context.CancelFunc) {
	s.mu.Lock()
	defer s.mu.Unlock()
	previous := s.jobs[index]
	if token <= previous.token || s.ctx.Err() != nil {
		return nil, nil
	}
	if previous.cancel != nil {
		previous.cancel()
	}
	ctx, cancel := context.WithCancel(s.ctx)
	s.jobs[index] = renderJob{token: token, cancel: cancel}
	return ctx, cancel
}

func (s *Service) CancelRender(id string, index, token int) {
	src := s.sources.get(id)
	if src == nil || index < 0 || index >= len(src.document.Pages) || token < 1 {
		return
	}
	src.mu.Lock()
	defer src.mu.Unlock()
	current := src.jobs[index]
	if token < current.token {
		return
	}
	if current.cancel != nil {
		current.cancel()
	}
	// Remember an early cancellation even if its render request has not arrived.
	src.jobs[index] = renderJob{token: token}
}

func (s *Service) RenderPage(id string, index, token int, zoom, dpr float64, overlays ...domain.Overlay) (string, error) {
	src := s.sources.get(id)
	if src == nil {
		return "", context.Canceled
	}
	if index < 0 || index >= len(src.document.Pages) || token < 1 {
		return "", fmt.Errorf("invalid page preview request")
	}
	if math.IsNaN(zoom) || math.IsNaN(dpr) {
		return "", fmt.Errorf("invalid preview scale")
	}
	ctx, cancel := src.beginRender(index, token)
	if ctx == nil {
		return "", context.Canceled
	}
	defer cancel()

	width, height := previewSize(src.document.Pages[index], zoom, dpr)
	source := src.data
	if moves := overlayImages(overlays); len(moves) != 0 {
		var err error
		source, err = imagePreviewPDF(ctx, source, index, moves)
		if err != nil {
			return "", err
		}
	}
	data, err := s.renderer.Render(ctx, bytes.NewReader(source), index, width, height)
	if err != nil {
		return "", fmt.Errorf("render page %d: %w", index+1, err)
	}
	if err := ctx.Err(); err != nil {
		return "", err
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(data), nil
}

func previewSize(page domain.PageDescriptor, zoom, dpr float64) (int, int) {
	scale := min(max(zoom, 0.4), 2.5) * min(max(dpr, 1), 2)
	// Keep very large source pages within the preview memory budget.
	scale = min(scale, 8192/max(page.WidthPt, page.HeightPt),
		math.Sqrt(16_000_000/page.WidthPt/page.HeightPt))
	width := max(1, int(math.Ceil(page.WidthPt*scale)))
	height := max(1, int(math.Ceil(page.HeightPt*scale)))
	return width, height
}
