package pdf

import (
	"bytes"
	"context"
	"fmt"
	"math"
	"net/http"
	"path/filepath"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
)

func validateExtension(name string) error {
	if !strings.EqualFold(filepath.Ext(name), ".pdf") {
		return fmt.Errorf("choose a file with the .pdf extension")
	}
	return nil
}

func validatePDF(ctx context.Context, name string, data []byte) ([]domain.PageDescriptor, error) {
	if err := validateExtension(name); err != nil {
		return nil, err
	}
	if !bytes.HasPrefix(data, []byte("%PDF-")) || http.DetectContentType(data) != "application/pdf" {
		return nil, fmt.Errorf("the file does not have a valid PDF header")
	}

	parsed, err := api.ReadAndValidate(ctx, bytes.NewReader(data), configuration())
	if err != nil {
		return nil, fmt.Errorf("pdfcpu could not read this PDF: %w", err)
	}
	boundaries, err := parsed.PageBoundaries(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("read PDF page dimensions: %w", err)
	}
	if len(boundaries) == 0 {
		return nil, fmt.Errorf("the PDF has no pages")
	}

	pages := make([]domain.PageDescriptor, len(boundaries))
	for index, boundary := range boundaries {
		media, crop := boundary.MediaBox(), boundary.CropBox()
		if media == nil || crop == nil {
			return nil, fmt.Errorf("page %d has no page bounds", index+1)
		}
		width := math.Min(media.UR.X, crop.UR.X) - math.Max(media.LL.X, crop.LL.X)
		height := math.Min(media.UR.Y, crop.UR.Y) - math.Max(media.LL.Y, crop.LL.Y)
		if boundary.Rot%180 != 0 {
			width, height = height, width
		}
		if !(width > 0 && height > 0) || math.IsInf(width, 0) || math.IsInf(height, 0) {
			return nil, fmt.Errorf("page %d has invalid dimensions", index+1)
		}
		pages[index] = domain.PageDescriptor{Index: index, WidthPt: width, HeightPt: height}
	}
	return pages, ctx.Err()
}
