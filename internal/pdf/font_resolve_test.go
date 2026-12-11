package pdf

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"runtime"
	"slices"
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
	if asset := selectExportAsset(installed, exportFace{"TT0", domain.FontRegular}); asset == nil || asset.Name != regular.Name {
		t.Fatal("cleaned text font no longer matches an existing subset-prefixed binding")
	}
	if aliases := FontPreviewAliases(regular.StudioFont); !slices.Equal(aliases, []string{"ABCDEF+TT0", "TT0"}) ||
		!slices.Equal(regular.Aliases, []string{"ABCDEF+TT0"}) {
		t.Fatalf("preview aliases %q for saved aliases %q", aliases, regular.Aliases)
	}
	family, err := InspectInstalledFamily(context.Background(), "Go", installed)
	if err != nil || len(family.Styles) != 2 || len(family.Styles[0].Glyphs) < 60 {
		t.Fatalf("reopened font has incomplete styles: %v", err)
	}
	local := localFontIndex{localExactPostScript: {"local font": {LocalFontMatch: domain.LocalFontMatch{Names: []string{"Local Font"}}}}}
	for name, status := range map[string]string{"Helvetica": "Standard 14", "Inter": "Web", "TT0": "Studio", "Local Font": "Local", "Mystery": "Missing"} {
		entry := domain.FontAuditEntry{Family: name, Names: []string{name}}
		if got := fontStatus(entry, []domain.StudioFont{regular.StudioFont}, local); got != status {
			t.Errorf("%s matched as %s, expected %s", name, got, status)
		}
	}
}

func TestFontVariantKey(t *testing.T) {
	for name, want := range map[string]string{
		"IMVDDN+InterstateLightCondensed": "interstatelightcondensed",
		"EOQAZV+InterstateMono-Blk":       "interstatemonoblack",
		"WYCDRL+InterstateMono-Black":     "interstatemonoblack",
		"Interstate_Lt Cond":              "interstatelightcondensed",
		"Interstate-MedCnObl":             "interstatemediumcondenseditalic",
		"Interstate Bd_Ital":              "interstatebolditalic",
		"Interstate-Roman":                "interstateregular",
		"FoundryCondPress-Light":          "foundrycondpresslight",
	} {
		if got := fontVariantKey(name); got != want {
			t.Errorf("fontVariantKey(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestAuditGroupsEquivalentEmbeddedFontNames(t *testing.T) {
	ctx := context.Background()
	var assets []domain.FontAsset
	state := domain.DocumentState{Pages: []domain.PageRef{{ID: "page", SourceID: "source"}}}
	for i, name := range []string{"EOQAZV+InterstateMono-Blk", "WYCDRL+InterstateMono-Black"} {
		alias := []string{"Fixture A", "Fixture B"}[i]
		assets = append(assets, domain.FontAsset{
			StudioFont: domain.StudioFont{Name: name, Family: alias, Style: domain.FontBold},
			Data:       testFontNames(name, name, stripFontSubset(name), "Black"),
		})
		state.TextEdits = append(state.TextEdits, domain.TextBlock{
			PageID: "page", IsModified: true, Text: alias, Rect: domain.RectPt{X: 48, Y: float64(40 + i*25), W: 120, H: 20},
			Style: domain.TextStyle{Font: alias, FontSize: 14, LineHeight: 1.15, Ink: "#000000", Bold: true},
		})
	}
	ctx = WithFontLibrary(ctx, func() ([]domain.FontAsset, error) { return assets, nil })
	data, err := Export(ctx, state, state.Pages, map[string][]byte{"source": testutil.Document(t)})
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, data)
	faces, err := discoverFonts(ctx, data, false)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	writeLocalFont(t, filepath.Join(dir, "mono.ttf"), "InterstateMono-Black", "Mono Black", "Mono", "Black")
	blocks := auditTestBlockFonts(t, data)
	entries := auditFontGroups(faces, nil, blocks, scanLocalFonts(ctx, []string{dir}))
	entries = slices.DeleteFunc(entries, func(entry domain.FontAuditEntry) bool { return entry.Status == "Standard 14" })
	if len(entries) != 1 || entries[0].Status != "Local" || !entries[0].Embedded || entries[0].Blocks != 2 ||
		len(entries[0].Names) != 2 || !slices.Contains(entries[0].Names, "InterstateMono-Blk") ||
		!slices.Contains(entries[0].Names, "InterstateMono-Black") {
		t.Fatalf("expected one installed embedded variant with both clean aliases: %+v", entries)
	}
	for _, alias := range []string{"EOQAZV+InterstateMono-Blk", "InterstateMono-Blk", "InterstateMono-Black"} {
		if got := entries[0].LocalFonts[alias]; !slices.Equal(got.Names, []string{"InterstateMono-Black", "Mono Black"}) || got.Style != domain.FontBold {
			t.Errorf("local preview names for %q: %v", alias, got)
		}
	}
}

func auditTestBlockFonts(t *testing.T, data []byte) map[string]int {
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
	blocks, err := renderer.extractText(context.Background(), bytes.NewReader(data), 0, "page")
	if err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, block := range blocks {
		counts[block.Style.Font]++
		if strings.HasPrefix(block.Style.Font, "Interstate") &&
			(!fontSubset.MatchString(block.Style.RawName) || block.Style.DisplayName != "Interstate Mono Black") {
			t.Fatalf("extracted font lost its raw name or display label: %+v", block.Style)
		}
	}
	if counts["InterstateMono-Blk"] != 1 || counts["InterstateMono-Black"] != 1 {
		t.Fatalf("text blocks did not retain both cleaned font names: %v", counts)
	}
	return counts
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

func TestExportMatchesInstalledCondensedBlackByAlias(t *testing.T) {
	dir := localExportTestDir(t)
	const text = "Elke dag weer een beetje kaas."
	for _, tt := range []struct {
		name       string
		postScript string
		restricted bool
	}{
		{"ProofSans", "ProofSansBlackCondensed", false},
		{"ProofOther", "ProofOtherBlackCondensed", true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			data := testFontNames(tt.postScript, tt.name+" BlackCondensed", tt.name, "BlackCondensed")
			tables := fontTables(data)
			if tt.restricted {
				big.PutUint16(tables["OS/2"][8:], 2)
				data = assembleSFNT("\x00\x01\x00\x00", tables)
			}
			if err := os.WriteFile(filepath.Join(dir, tt.name+".ttf"), data, 0600); err != nil {
				t.Fatal(err)
			}
			pages := []domain.PageRef{{ID: "page", SourceID: "source"}}
			name := tt.name + "-BlackCond"
			style := domain.TextStyle{Font: name, RawName: "ABCDEF+" + name,
				FontSize: 24, LineHeight: 1, Ink: "#000000"}
			edits := []domain.TextBlock{{PageID: "page", IsModified: true, Text: text,
				Rect: domain.RectPt{X: 48, Y: 40, W: 440, H: 42}, Style: style}}
			source := testutil.Document(t)
			out, err := Export(t.Context(), domain.DocumentState{Pages: pages, TextEdits: edits},
				pages, map[string][]byte{"source": source})
			if err != nil {
				t.Fatal(err)
			}
			testutil.Validate(t, out)
			assertLocalFontExport(t, out, data, text, tt.restricted)
		})
	}
}

func localExportTestDir(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	var dir string
	switch runtime.GOOS {
	case "windows":
		t.Setenv("WINDIR", root)
		t.Setenv("LOCALAPPDATA", root)
		dir = filepath.Join(root, "Microsoft", "Windows", "Fonts")
	case "darwin":
		t.Setenv("HOME", root)
		dir = filepath.Join(root, "Library", "Fonts")
	default:
		t.Setenv("XDG_DATA_HOME", root)
		dir = filepath.Join(root, "fonts")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	return dir
}

func assertLocalFontExport(t *testing.T, data, program []byte, text string, restricted bool) {
	t.Helper()
	faces, err := discoverFonts(t.Context(), data, false)
	if err != nil {
		t.Fatal(err)
	}
	embedded := slices.ContainsFunc(faces, func(face pdfFont) bool { return bytes.Equal(face.program, program) })
	if embedded == restricted {
		t.Errorf("embedded %t with restricted embedding %t", embedded, restricted)
	}
	if restricted {
		content := exportContent(t, data, 1)
		if !strings.Contains(content, " c\n") || !strings.Contains(content, "f\nQ\n") || !strings.Contains(content, "Tf 3 Tr") {
			t.Error("expected painted glyph outlines and invisible search text")
		}
	}
	blocks, err := exportRenderer(t).extractText(t.Context(), bytes.NewReader(data), 0, "page")
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(blocks, func(block domain.TextBlock) bool { return strings.Contains(block.Text, text) }) {
		t.Errorf("exported text could not be extracted: %q", text)
	}
}
