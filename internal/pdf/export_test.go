package pdf

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"

	"github.com/pdfcpu/pdfcpu/pkg/api"
)

func TestExportEC10EC11UsesDisplayedCoordinatesOnRotatedCrop(t *testing.T) {
	ctx := t.Context()
	var intrinsic bytes.Buffer
	if err := api.Rotate(ctx, bytes.NewReader(testutil.Document(t)), &intrinsic, 90, []string{"2"}, configuration()); err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, intrinsic.Bytes())
	sources := map[string][]byte{"source": intrinsic.Bytes()}
	original := bytes.Clone(intrinsic.Bytes())
	renderer := exportRenderer(t)
	for _, step := range []struct{ user, width, height int }{{0, 700, 360}, {90, 360, 700}, {180, 700, 360}, {270, 360, 700}} {
		ref := domain.PageRef{ID: "page", SourceID: "source", Index: 1, Rotation: step.user}
		annot := exportOverlay("mark", ref.ID, "rectangle", 21, 28)
		annot.Fill = "#FF00FF"
		state := domain.DocumentState{Pages: []domain.PageRef{ref}, Overlays: []domain.Overlay{annot}}
		data := exportForTest(t, state, state.Pages, sources)
		rendered := renderExport(t, renderer, data, 0, step.width, step.height)
		if got := color.NRGBAModel.Convert(rendered.At(29, 34)); got != (color.NRGBA{255, 0, 255, 255}) {
			t.Errorf("user rotation %d: overlay pixel is %v", step.user, got)
		}
		content := exportContent(t, data, 1)
		if !strings.Contains(content, " Tj") {
			t.Errorf("user rotation %d: original text operators were lost", step.user)
		}
	}
	if !bytes.Equal(original, intrinsic.Bytes()) {
		t.Fatal("export modified the source buffer")
	}
}

func TestExportKeepsOverlaysAcrossPageActionsEC22(t *testing.T) {
	source := testutil.Document(t)
	sources := map[string][]byte{"source": source}
	pages := []domain.PageRef{{ID: "A", SourceID: "source"}, {ID: "B", SourceID: "source", Index: 1}}
	notes := []domain.Overlay{exportOverlay("A1", "A", "note", 45, 70), exportOverlay("B1", "B", "note", 45, 70)}
	notes[0].Text, notes[1].Text = "note on A", "note on B"
	pen := exportOverlay("pen", "A", "pen", 50, 60)
	pen.Points = []domain.PointPt{{X: 50, Y: 60}, {X: 70, Y: 72}}
	state := domain.DocumentState{Pages: pages, Overlays: append(notes, pen)}
	apply := func(action, duplicate string, ids ...string) {
		t.Helper()
		sizes := make([]domain.PageDescriptor, len(state.Pages))
		for i, page := range state.Pages {
			w, h := 612.0, 792.0
			if page.Index == 1 {
				w, h = 360, 700
			}
			if page.Rotation%180 != 0 {
				w, h = h, w
			}
			sizes[i] = domain.PageDescriptor{WidthPt: w, HeightPt: h}
		}
		next, err := EditPages(state.Pages, action, ids, nil)
		if err != nil {
			t.Fatal(err)
		}
		state.Overlays = domain.RemapOverlays(state, next, sizes, duplicate)
		state.Pages = next
	}
	apply("rotate-right", "", "A")
	data := exportForTest(t, state, state.Pages, sources)
	if content := exportContent(t, data, 1); !strings.Contains(content, "732.000000 50.000000 m\n720.000000 70.000000 l") {
		t.Fatalf("the rotated pen path did not follow its page:\n%s", content)
	}
	if pen.Points[0] != (domain.PointPt{X: 50, Y: 60}) {
		t.Fatal("page edits mutated an earlier snapshot")
	}
	apply("reorder", "", "B", "A")
	data = exportForTest(t, state, state.Pages, sources)
	checkNote(t, exportContent(t, data, 1), "31", "6e6f7465206f6e2042")
	checkNote(t, exportContent(t, data, 2), "32", "6e6f7465206f6e2041")
	selected := exportForTest(t, state, state.Pages[1:], sources)
	checkNote(t, exportContent(t, selected, 1), "32", "6e6f7465206f6e2041")
	apply("duplicate", "A", "A")
	data = exportForTest(t, state, state.Pages, sources)
	checkNote(t, exportContent(t, data, 3), "33", "6e6f7465206f6e2041")
	apply("delete", "", "B", "A")
	data = exportForTest(t, state, state.Pages, sources)
	checkNote(t, exportContent(t, data, 1), "31", "6e6f7465206f6e2041")
	if len(state.Overlays) != 2 || state.Overlays[0].ID == notes[0].ID {
		t.Fatalf("unexpected annotations after removing the originals: %+v", state.Overlays)
	}
}

func TestExportEC13EC15EC16MasksAndWritesStyledWinAnsiText(t *testing.T) {
	refs := []domain.PageRef{{ID: "page"}}
	style := domain.TextStyle{Font: "Times New Roman", FontSize: 12, Bold: true, Italic: true, Underline: true,
		Strike: true, Alignment: "justify", LineHeight: 1.2, LetterSpacing: 0.4, Ink: "#152030", OpticalStroke: 0.8}
	lines := []domain.RectPt{{X: 20, Y: 20, W: 50, H: 11}, {X: 20, Y: 35, W: 60, H: 11}}
	cleared := domain.TextBlock{PageID: "page", IsModified: true, IsOriginal: true, OriginalLineRects: lines,
		Rect: domain.RectPt{X: 20, Y: 20, W: 62, H: 26}, Background: "#ABCDEF", BackgroundMode: domain.BgAuto}
	added := domain.TextBlock{PageID: "page", IsModified: true, Style: style, Text: "“é” — … • 😀",
		Rect: domain.RectPt{X: 40, Y: 70, W: 120, H: 35}, BackgroundMode: domain.BgNone}
	state := domain.DocumentState{Pages: refs, TextEdits: []domain.TextBlock{cleared, added}}
	content := exportContent(t, exportForTest(t, state, refs, nil), 1)
	for _, want := range []string{"18.500000 18.500000 53.000000 14.000000 re f",
		"18.500000 33.500000 63.000000 14.000000 re f", "2 Tr 0.400000 Tc", "0.800000 w", "<22e922202d202e2e2e2095>"} {
		if !strings.Contains(content, want) {
			t.Errorf("content did not contain %q:\n%s", want, content)
		}
	}
	if strings.Count(content, " re f") != 2 {
		t.Fatalf("expected per-line masks only:\n%s", content)
	}
}

func TestExportEC04ImagesAndVectorOverlayKinds(t *testing.T) {
	state := domain.DocumentState{Pages: []domain.PageRef{{ID: "page"}}}
	for _, kind := range []string{"highlight", "underline", "strike", "pen", "marker", "pencil", "freehand",
		"rectangle", "rounded", "ellipse", "triangle", "line", "arrow", "image", "signature", "corrupt"} {
		o := exportOverlay(kind, "page", kind, 50, 50+35*float64(len(state.Overlays)))
		switch kind {
		case "image":
			o.Asset = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"
			o.Opacity = 0.7
		case "signature":
			o.Asset = exportPNG(t)
		case "corrupt":
			o.Kind, o.Asset = "image", "data:image/png;base64,YnJva2Vu"
		case "pencil":
			o.Points = []domain.PointPt{{X: 50, Y: o.Rect.Y}}
		case "pen", "marker", "freehand", "line", "arrow":
			o.Points = []domain.PointPt{{X: 50, Y: o.Rect.Y}, {X: 65, Y: o.Rect.Y + 10}}
		}
		o.Fill = "#CBCDEF"
		state.Overlays = append(state.Overlays, o)
	}
	output := exportForTest(t, state, state.Pages, nil)
	content := exportContent(t, output, 1)
	for _, op := range []string{" re f", " l S", " c\n", " h\n", "/Folio0 gs", "2 J", "1 J"} {
		if !strings.Contains(content, op) {
			t.Errorf("missing vector operation %q", op)
		}
	}
	if strings.Count(content, " Do Q") != 2 {
		t.Fatalf("expected the PNG and WebP to be embedded and the damaged image skipped:\n%s", content)
	}
	rendered := renderExport(t, exportRenderer(t), output, 0, 612, 792)
	top := color.NRGBAModel.Convert(rendered.At(55, 543))
	bottom := color.NRGBAModel.Convert(rendered.At(55, 552))
	if top != (color.NRGBA{255, 0, 0, 255}) || bottom != (color.NRGBA{0, 0, 255, 255}) {
		t.Fatalf("PNG placement flipped or distorted the image: top %v, bottom %v", top, bottom)
	}
}

func TestExportCancellationAndUneditedOutput(t *testing.T) {
	data := testutil.Document(t)
	sources := map[string][]byte{"original": data}
	state := domain.DocumentState{Pages: []domain.PageRef{{ID: "a", SourceID: "original"}, {ID: "b", SourceID: "original", Index: 1}}}
	if actual := exportForTest(t, state, state.Pages, sources); !bytes.Equal(actual, data) {
		t.Fatal("unmodified PDF changed")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := Export(ctx, state, state.Pages, sources); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}
}

func exportOverlay(id, page, kind string, x, y float64) domain.Overlay {
	return domain.Overlay{ID: id, PageID: page, Kind: kind, Color: "#162149", Width: 2, Opacity: 1,
		Rect: domain.RectPt{X: x, Y: y, W: 20, H: 14}}
}

func exportForTest(t *testing.T, state domain.DocumentState, pages []domain.PageRef, sources map[string][]byte) []byte {
	t.Helper()
	data, err := Export(t.Context(), state, pages, sources)
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, data)
	return data
}

func exportContent(t *testing.T, data []byte, page int) string {
	t.Helper()
	doc, err := api.ReadAndValidate(t.Context(), bytes.NewReader(data), configuration())
	if err != nil {
		t.Fatal(err)
	}
	dict, _, _, err := doc.PageDict(t.Context(), page, false)
	if err != nil {
		t.Fatal(err)
	}
	content, err := doc.PageContent(dict, page)
	if err != nil {
		t.Fatal(err)
	}
	return string(content)
}

func checkNote(t *testing.T, content, number, label string) {
	t.Helper()
	if !strings.Contains(content, "<"+number+"> Tj") || !strings.Contains(content, "<"+label+"> Tj") {
		t.Fatalf("note %s with content %s was lost or renumbered incorrectly:\n%s", number, label, content)
	}
}

func exportRenderer(t *testing.T) *PDFiumRenderer {
	t.Helper()
	renderer, err := NewPDFiumRenderer()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := renderer.Close(); err != nil {
			t.Error(err)
		}
	})
	return renderer
}

func renderExport(t *testing.T, renderer *PDFiumRenderer, data []byte, page, w, h int) image.Image {
	t.Helper()
	raw, err := renderer.Render(t.Context(), bytes.NewReader(data), page, w, h)
	if err != nil {
		t.Fatal(err)
	}
	pixels, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	return pixels
}

func exportPNG(t *testing.T) string {
	t.Helper()
	image := image.NewNRGBA(image.Rect(0, 0, 2, 2))
	for x := range 2 {
		image.SetNRGBA(x, 0, color.NRGBA{255, 0, 0, 255})
		image.SetNRGBA(x, 1, color.NRGBA{0, 0, 255, 255})
	}
	var data bytes.Buffer
	if err := png.Encode(&data, image); err != nil {
		t.Fatal(err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(data.Bytes())
}
