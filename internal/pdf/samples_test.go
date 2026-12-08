package pdf

import (
	"context"
	"errors"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"
)

func TestSamplesProduceValidPDFs(t *testing.T) {
	want := []domain.SampleDescriptor{
		{ID: "q3-cloud", Title: "Q3 Enterprise Cloud Proposal", Category: "Proposal", PageCount: 3},
		{ID: "master-services", Title: "Master Services Agreement", Category: "Legal", PageCount: 2},
		{ID: "atlas-design", Title: "Atlas Studio Design Specification", Category: "Design", PageCount: 2},
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service := NewService(nil)
	samples := Samples()
	if len(samples) != len(want) {
		t.Fatalf("got %d samples, want %d", len(samples), len(want))
	}
	for i, sample := range samples {
		if sample != want[i] {
			t.Fatalf("sample %d: got %+v, want %+v", i, sample, want[i])
		}
		t.Run(sample.ID, func(t *testing.T) {
			doc, err := service.OpenSample(ctx, sample.ID)
			if err != nil {
				t.Fatal(err)
			}
			if doc.Title != sample.Title || len(doc.Pages) != sample.PageCount {
				t.Fatalf("unexpected sample document: %+v", doc)
			}
			testutil.Validate(t, service.sources.get(doc.ID).data)
		})
	}
}

func TestOpenSampleRejectsUnknownOrCanceledRequest(t *testing.T) {
	service := NewService(nil)
	if _, err := service.OpenSample(context.Background(), "missing"); err == nil {
		t.Fatal("unknown sample was opened")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := service.OpenSample(ctx, "q3-cloud"); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}
}
