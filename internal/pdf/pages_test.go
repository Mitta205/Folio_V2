package pdf

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"

	"github.com/pdfcpu/pdfcpu/pkg/api"
)

func TestEditAndExtractPagesInDocumentOrder(t *testing.T) {
	ctx := t.Context()
	data := testutil.Document(t)
	original := bytes.Clone(data)
	service := NewService(nil)
	document, err := service.open(ctx, "Fixture.pdf", data)
	if err != nil {
		t.Fatal(err)
	}
	pages := PageRefs(document)
	first, second := pages[0].ID, pages[1].ID
	next := editForTest(t, pages, "reorder", second, first)
	next = editForTest(t, next, "duplicate", second)
	duplicate := next[1].ID
	if duplicate == second || next[1].Index != next[0].Index {
		t.Fatal("duplicate did not get its own page ID")
	}
	next = editForTest(t, next, "rotate-left", duplicate)
	next = editForTest(t, next, "blank")
	next = editForTest(t, next, "delete", first)
	if pages[1].ID != second || pages[1].Rotation != 0 {
		t.Fatal("editing mutated the original page sequence")
	}
	selection, err := SelectPages(next, []string{next[2].ID, duplicate, second})
	if err != nil || len(selection) != 3 || selection[0].ID != second {
		t.Fatalf("wrong selection order: %v, %v", selection, err)
	}
	output := buildForTest(t, selection, map[string][]byte{document.Source.ID: data})
	got, err := validatePDF(ctx, "Extracted.pdf", output)
	if err != nil {
		t.Fatal(err)
	}
	dimensions := [][2]float64{{360, 700}, {700, 360}, {612, 792}}
	for i, page := range got {
		if [2]float64{page.WidthPt, page.HeightPt} != dimensions[i] {
			t.Errorf("page %d: dimensions %+v, want %v", i+1, page, dimensions[i])
		}
	}
	if len(got) != len(dimensions) || !bytes.Equal(data, original) {
		t.Fatal("wrong output page count or source bytes were modified")
	}
}

func TestEC03RejectsEmptyDocumentAndInvalidSelections(t *testing.T) {
	pages := []domain.PageRef{{ID: "one"}, {ID: "two"}}
	for _, selection := range [][]string{{"one", "two"}, {"one", "one"}, {"missing"}, nil} {
		if _, err := EditPages(pages, "delete", selection, nil); err == nil {
			t.Errorf("delete accepted %v", selection)
		}
	}
	if _, err := EditPages(pages[:1], "delete", []string{"one"}, nil); err == nil {
		t.Error("removed the last single page")
	}
	if _, err := SelectPages(pages, []string{"missing"}); err == nil {
		t.Error("extracted a missing page")
	}
	if _, err := BuildPages(t.Context(), nil, nil); err == nil {
		t.Error("built a document with no pages")
	}
}

func TestEC11ComposeAllQuadrantsWithIntrinsicRotation(t *testing.T) {
	ctx := t.Context()
	var intrinsic bytes.Buffer
	if err := api.Rotate(ctx, bytes.NewReader(testutil.Document(t)), &intrinsic, 90, []string{"1"}, configuration()); err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, intrinsic.Bytes())
	pages := []domain.PageRef{{ID: "first", SourceID: "main"}}
	for _, expected := range []int{90, 180, 270, 0} {
		output := buildForTest(t, pages, map[string][]byte{"main": intrinsic.Bytes()})
		parsed, err := api.ReadAndValidate(ctx, bytes.NewReader(output), configuration())
		if err != nil {
			t.Fatal(err)
		}
		bounds, err := parsed.PageBoundaries(ctx, nil)
		if err != nil || len(bounds) != 1 || bounds[0].Rot != expected {
			t.Fatalf("expected rotation %d: %v, %v", expected, bounds, err)
		}
		pages = editForTest(t, pages, "rotate-right", "first")
	}
}

func TestEC02MergeValidatesInputAndKeepsOriginalSources(t *testing.T) {
	ctx := t.Context()
	data := testutil.Document(t)
	path := filepath.Join(t.TempDir(), "Second.PDF")
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	service := NewService(nil)
	document, err := service.open(ctx, "First.pdf", data)
	if err != nil {
		t.Fatal(err)
	}
	original, err := service.SourceBytes(document.ID)
	if err != nil {
		t.Fatal(err)
	}
	mutable, err := service.SourceBytes(document.ID)
	if err != nil {
		t.Fatal(err)
	}
	mutable[0] = 'X'
	added, second, err := ReadPageSource(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("%PDF-invalid"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := ReadPageSource(ctx, path); err == nil {
		t.Fatal("accepted a corrupt merge input")
	}
	stillOriginal, err := service.SourceBytes(document.ID)
	if err != nil || !bytes.Equal(stillOriginal, original) {
		t.Fatal("merge input loading changed the original document")
	}
	merged, err := EditPages(PageRefs(document), "merge", nil, added)
	if err != nil || !slices.Equal(merged[2:], added) {
		t.Fatalf("wrong merged pages: %v, %v", merged, err)
	}
	sources := map[string][]byte{document.Source.ID: original, added[0].SourceID: second}
	out := buildForTest(t, merged, sources)
	parsed, err := validatePDF(ctx, "Merged.pdf", out)
	if err != nil || len(parsed) != 4 {
		t.Fatalf("wrong merge output: %v, %v", parsed, err)
	}
	if _, err := BuildPages(ctx, merged, nil); err == nil {
		t.Fatal("built a document without its original sources")
	}
}

func TestOpenPagesAndThumbnailPreview(t *testing.T) {
	ctx := t.Context()
	data := testutil.Document(t)
	service := NewService(stubRenderer(func(_ context.Context, data *bytes.Reader, index, width, height int) ([]byte, error) {
		if data.Len() == 0 || index != 0 || width != 320 || height != 247 {
			t.Fatalf("wrong thumbnail request: %d / %d × %d", index, width, height)
		}
		return []byte("PNG"), nil
	}))
	document, err := service.open(ctx, "Fixture.pdf", data)
	if err != nil {
		t.Fatal(err)
	}
	pages := PageRefs(document)
	pages = editForTest(t, pages, "rotate-right", pages[0].ID)
	sources := map[string][]byte{document.Source.ID: data}
	result, err := service.OpenPages(ctx, domain.DocumentState{Pages: pages}, sources)
	if err != nil || result.ID == document.ID || result.Pages[0].WidthPt != 792 {
		t.Fatalf("wrong preview: %v, %v", result, err)
	}
	resultBytes, err := service.SourceBytes(result.ID)
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, resultBytes)
	if _, err := service.RenderThumbnail(document.ID, 0); !errors.Is(err, context.Canceled) {
		t.Fatalf("obsolete thumbnail was not canceled: %v", err)
	}
	if _, err := service.RenderThumbnail(result.ID, len(result.Pages)); err == nil {
		t.Fatal("rendered an invalid page")
	}
	if url, err := service.RenderThumbnail(result.ID, 0); err != nil || !strings.HasPrefix(url, "data:image/png;base64,") {
		t.Fatalf("thumbnail = %q, %v", url, err)
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := BuildPages(canceled, pages, sources); !errors.Is(err, context.Canceled) {
		t.Fatalf("page building didn't respect cancellation: %v", err)
	}
}

func editForTest(t *testing.T, pages []domain.PageRef, action string, ids ...string) []domain.PageRef {
	t.Helper()
	result, err := EditPages(pages, action, ids, nil)
	if err != nil {
		t.Fatalf("%s: %v", action, err)
	}
	return result
}

func buildForTest(t *testing.T, pages []domain.PageRef, sources map[string][]byte) []byte {
	t.Helper()
	result, err := BuildPages(t.Context(), pages, sources)
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, result)
	return result
}
