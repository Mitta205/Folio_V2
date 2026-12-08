package pdf

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"

	"Folio_V2/internal/pdf/testutil"

	"github.com/pdfcpu/pdfcpu/pkg/api"
)

func TestValidatePDF(t *testing.T) {
	ctx := context.Background()
	data := testutil.Document(t)
	pages, err := validatePDF(ctx, "Fixture.PDF", data)
	if err != nil {
		t.Fatal(err)
	}
	if len(pages) != 2 || pages[0].Index != 0 || pages[1].Index != 1 {
		t.Fatalf("unexpected pages: %+v", pages)
	}
	if pages[0].WidthPt != 612 || pages[0].HeightPt != 792 ||
		pages[1].WidthPt != 360 || pages[1].HeightPt != 700 {
		t.Fatalf("incorrect media/crop dimensions: %+v", pages)
	}

	var rotated bytes.Buffer
	if err := api.Rotate(ctx, bytes.NewReader(data), &rotated, 90, []string{"2"}, configuration()); err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, rotated.Bytes())
	pages, err = validatePDF(ctx, "rotated.pdf", rotated.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	if pages[1].WidthPt != 700 || pages[1].HeightPt != 360 {
		t.Fatalf("unexpected rotated dimensions: %+v", pages[1])
	}
}

func TestValidatePDFRejectsInvalidInput(t *testing.T) {
	data := testutil.Document(t)
	for _, test := range []struct {
		name, file, message string
		data                []byte
	}{
		{"wrong extension", "fixture.txt", ".pdf extension", data},
		{"missing header", "not-a-pdf.pdf", "valid PDF header", []byte("plain text")},
		{"empty file", "empty.pdf", "valid PDF header", nil},
		{"corrupt PDF", "corrupt.pdf", "pdfcpu could not read", []byte("%PDF-1.7\ntruncated")},
	} {
		t.Run(test.name, func(t *testing.T) {
			pages, err := validatePDF(context.Background(), test.file, test.data)
			if err == nil || !strings.Contains(err.Error(), test.message) || pages != nil {
				t.Fatalf("expected %q, got pages=%v error=%v", test.message, pages, err)
			}
		})
	}
}

func TestValidatePDFCanceled(t *testing.T) {
	data := testutil.Document(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := validatePDF(ctx, "fixture.pdf", data); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}
}
