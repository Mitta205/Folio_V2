package pdf

import (
	"context"
	"errors"
	"math"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"

	"github.com/klippa-app/go-pdfium/responses"
)

func TestExtractedStylePreservesRawFontNameAndFormatsDisplay(t *testing.T) {
	font := &responses.FontInformation{Name: "ABCDEF+InterstateLightCondensed"}
	style := extractedStyle(font, 12)
	if style.Font != "InterstateLightCondensed" || style.RawName != font.Name ||
		style.DisplayName != "Interstate Light Condensed" {
		t.Fatalf("extracted font: %+v", style)
	}
	if face := exportFaceFor(style); face.name != font.Name {
		t.Fatalf("export lost the original PostScript name: %+v", face)
	}
	style.Font = "Helvetica"
	if face := exportFaceFor(style); face.name != "Helvetica" {
		t.Fatalf("export reused the previous PostScript name after substitution: %+v", face)
	}
}

func TestClusterTextSeparatesColumnsAndBullets(t *testing.T) {
	style := domain.TextStyle{Font: "Helvetica", FontSize: 10, LineHeight: 1.15, Alignment: "left"}
	span := func(text string, x, baseline, width float64) textSpan {
		return textSpan{text, domain.RectPt{X: x, Y: baseline - 8, W: width, H: 10}, baseline, style}
	}
	groups := clusterText([]textSpan{
		span("Left", 20, 20, 20), span("column", 43, 23, 35), span("Right column", 120, 21, 70),
		span("Left continues", 20, 34, 60), span("Right continues", 120, 35, 72),
		span("1. New list item", 20, 48, 65), span("list continuation", 28, 62, 70),
		span("• Second item", 20, 76, 62),
	})
	want := []string{"Left column Left continues", "Right column Right continues", "1. New list item list continuation", "• Second item"}
	if len(groups) != len(want) {
		t.Fatalf("got %d blocks, want %d", len(groups), len(want))
	}
	for i, paragraph := range groups {
		block := paragraph.block("test", "page")
		if block.Text != want[i] || len(block.OriginalLineRects) != len(paragraph.lines) {
			t.Errorf("block %d: %+v", i, block)
		}
	}
}

func TestTextBaselineAndGapThresholds(t *testing.T) {
	style := domain.TextStyle{Font: "Helvetica", FontSize: 10}
	first := textSpan{"a", domain.RectPt{X: 1, W: 5}, 10, style}
	second := textSpan{"b", domain.RectPt{X: 27, W: 5}, 14.19, style}
	if lines := textLines([]textSpan{first, second}); len(lines) != 1 {
		t.Fatalf("expected one line inside both thresholds: %+v", lines)
	}
	second.baseline = 14.21
	if lines := textLines([]textSpan{first, second}); len(lines) != 2 {
		t.Fatalf("expected separate baselines: %+v", lines)
	}
	second.baseline, second.rect.X = 10, 27.1
	if lines := textLines([]textSpan{first, second}); len(lines) != 2 {
		t.Fatalf("expected separate columns: %+v", lines)
	}
}

func TestExtractPageTextFromRotatedPDF(t *testing.T) {
	renderer, err := NewPDFiumRenderer()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := renderer.Close(); err != nil {
			t.Error(err)
		}
	})
	service := NewService(renderer)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	state := domain.DocumentState{Pages: []domain.PageRef{{ID: "page", SourceID: "fixture", Index: 1}}}
	sources := map[string][]byte{"fixture": testutil.Document(t)}
	sampler := &ColorSampler{}
	var original domain.TextBlock
	for _, angle := range []int{0, 90, 180, 270} {
		block, page := extractRotatedTestBlock(t, service, ctx, state, sources, sampler, angle)
		if angle == 0 {
			original = block
		}
		if block.ID != original.ID || block.Angle != angle || block.Rect.X < 0 || block.Rect.Y < 0 ||
			block.Rect.X+block.Rect.W > page.WidthPt || block.Rect.Y+block.Rect.H > page.HeightPt {
			t.Fatalf("page %d°: invalid geometry %+v (page %+v)", angle, block, page)
		}
		want := rotateTextRect(original.Rect, 360, 700, angle)
		if math.Abs(block.Rect.X-want.X)+math.Abs(block.Rect.Y-want.Y) > 0.1 {
			t.Fatalf("page %d°: got %+v, want %+v", angle, block.Rect, want)
		}
	}
}

func extractRotatedTestBlock(t *testing.T, s *Service, ctx context.Context, state domain.DocumentState, sources map[string][]byte,
	sampler *ColorSampler, angle int) (domain.TextBlock, domain.PageDescriptor) {
	t.Helper()
	state.Pages[0].Rotation = angle
	doc, err := s.OpenPages(ctx, state, sources)
	if err != nil {
		t.Fatal(err)
	}
	data, err := s.SourceBytes(doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, data)
	blocks, err := s.ExtractPageText(doc.ID, 0, "page", sampler)
	if err != nil || len(blocks) != 1 {
		t.Fatalf("extract at %d°: %+v, %v", angle, blocks, err)
	}
	b := blocks[0]
	if b.Text != "Second page" || b.PageID != "page" || !b.IsOriginal || b.Style.FontSize != 20 ||
		b.Background != "#FFFFFF" || !darkGrayInk(b.Style.Ink) || len(b.OriginalLineRects) != 1 {
		t.Fatalf("unexpected extracted text: %+v", b)
	}
	return b, doc.Pages[0]
}

func darkGrayInk(ink string) bool {
	return len(ink) == 7 && ink[:2] == "#0" && ink[1:3] == ink[3:5] && ink[3:5] == ink[5:7]
}

func TestExtractPageTextRejectsUnavailablePDF(t *testing.T) {
	blocks, err := NewService(nil).ExtractPageText("missing", 0, "page", &ColorSampler{})
	if len(blocks) != 0 || !errors.Is(err, context.Canceled) {
		t.Fatalf("missing PDF: %+v, %v", blocks, err)
	}
}

func TestRotatePageTextPreservesAddedAndChangedText(t *testing.T) {
	rect := domain.RectPt{X: 10, Y: 40, W: 220, H: 32}
	size := domain.PageDescriptor{WidthPt: 612, HeightPt: 792}
	original := domain.TextBlock{PageID: "page", ID: "original-0", IsOriginal: true, IsModified: true,
		Rect: rect, OriginalLineRects: []domain.RectPt{rect}}
	added := domain.TextBlock{PageID: "page", ID: "added-1", Text: "Preserve me", Rect: rect}
	want := domain.RectPt{X: 720, Y: 10, W: 32, H: 220}
	rotated := RotatePageText(added, size, 90)
	if rotated.Text != added.Text || rotated.PageID != added.PageID || rotated.Rect != want || rotated.Angle != 90 {
		t.Fatalf("rotated edits: %+v", rotated)
	}
	rotated = RotatePageText(original, size, 90)
	if rotated.OriginalLineRects[0] != want || original.OriginalLineRects[0] != rect {
		t.Fatal("original mask geometry was not independently rotated")
	}
}
