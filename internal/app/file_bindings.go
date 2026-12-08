package app

import (
	"context"
	"errors"
	"fmt"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) ChoosePDF() (string, error) {
	select {
	case <-a.ready:
	case <-a.lifetime.Done():
		return "", a.lifetime.Err()
	}
	path, err := runtime.OpenFileDialog(a.wailsCtx, runtime.OpenDialogOptions{
		Title: "Open PDF",
		Filters: []runtime.FileFilter{
			{DisplayName: "PDF documents (*.pdf)", Pattern: "*.pdf"},
		},
	})
	if err != nil {
		return "", fmt.Errorf("open file dialog: %w", err)
	}
	return path, nil
}

func (a *App) OpenPDF(path string) (*domain.StudioDocument, error) {
	return a.pdf.OpenFile(a.lifetime, path)
}

func (a *App) Samples() []domain.SampleDescriptor {
	return pdf.Samples()
}

func (a *App) OpenSample(id string) (*domain.StudioDocument, error) {
	return a.pdf.OpenSample(a.lifetime, id)
}

func (a *App) RenderPage(id string, index, token int, zoom, dpr float64) (string, error) {
	result, err := a.pdf.RenderPage(id, index, token, zoom, dpr)
	if errors.Is(err, context.Canceled) {
		return "", nil
	}
	return result, err
}

func (a *App) CancelRender(id string, index, token int) {
	a.pdf.CancelRender(id, index, token)
}
