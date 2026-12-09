package pdf

import (
	"bytes"
	"context"
	"strings"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"

	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/goregular"
)

func TestFontResolutionAndReopening(t *testing.T) {
	regular, err := InspectFontFile(goregular.TTF, ".TTF", []string{"ABCDEF+TT0"})
	if err != nil {
		t.Fatal(err)
	}
	bold, err := InspectFontFile(gobold.TTF, ".ttf", nil)
	if err != nil || bold.Style != domain.FontBold {
		t.Fatalf("inspect bold font: %+v, %v", bold.StudioFont, err)
	}
	if _, err := InspectFontFile([]byte("not a font"), ".ttf", nil); err == nil {
		t.Fatal("invalid font accepted")
	}
	installed := []domain.FontAsset{regular, bold}
	if asset := selectExportAsset(installed, exportFace{"Go", domain.FontBold}); asset == nil || asset.Style != domain.FontBold {
		t.Fatalf("wrong export face: %v", asset)
	}
	family, err := InspectInstalledFamily(context.Background(), "Go", installed)
	if err != nil || len(family.Styles) != 2 || len(family.Styles[0].Glyphs) < 60 {
		t.Fatalf("reopened font has incomplete styles: %v", err)
	}
	for name, status := range map[string]string{"Helvetica": "Standard 14", "Inter": "Web", "TT0": "Studio", "Local Font": "Local", "Mystery": "Missing"} {
		entry := domain.FontAuditEntry{Family: name, Names: []string{name}}
		if got := fontStatus(entry, []domain.StudioFont{regular.StudioFont}, map[string]bool{"localfont": true}); got != status {
			t.Errorf("%s matched as %s, expected %s", name, got, status)
		}
	}
}

func TestStudioFontEmbeddingValidatesAndPreservesUnicode(t *testing.T) {
	ctx := context.Background()
	asset, err := InspectFontFile(goregular.TTF, "ttf", []string{"Bound family"})
	if err != nil {
		t.Fatal(err)
	}
	ctx = WithFontLibrary(ctx, func() ([]domain.FontAsset, error) { return []domain.FontAsset{asset}, nil })
	source := testutil.Document(t)
	before := bytes.Clone(source)
	state := domain.DocumentState{Pages: []domain.PageRef{{ID: "page", SourceID: "source"}}}
	const content = "Édit & coût €"
	state.TextEdits = []domain.TextBlock{{
		PageID: "page", IsModified: true, Text: content, Rect: domain.RectPt{X: 48, Y: 40, W: 300, H: 42},
		Style: domain.TextStyle{Font: "Bound family", FontSize: 24, LineHeight: 1.15, Ink: "#000000", Alignment: "justify"},
	}}
	data, err := Export(ctx, state, state.Pages, map[string][]byte{"source": source})
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, data)
	if !bytes.Equal(source, before) {
		t.Fatal("export modified the source bytes")
	}
	faces, err := discoverFonts(ctx, data, true)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, face := range faces {
		if face.family == "Go" {
			found = bytes.Equal(face.program, goregular.TTF) && face.characterCodes()['€'].mapped
		}
	}
	if !found {
		t.Fatal("missing original embedded font program or Unicode mapping")
	}
	renderer, err := NewPDFiumRenderer()
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := renderer.Close(); err != nil {
			t.Error(err)
		}
	}()
	blocks, err := renderer.extractText(ctx, bytes.NewReader(data), 0, "page")
	if err != nil {
		t.Fatal(err)
	}
	for _, block := range blocks {
		if strings.Contains(block.Text, content) {
			return
		}
	}
	t.Fatalf("embedded Unicode text could not be read: %+v", blocks)
}
