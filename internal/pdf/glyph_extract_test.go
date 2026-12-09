package pdf

import (
	"bytes"
	"context"
	"errors"
	"math"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

func TestEC28MeridianBrandGlyphs(t *testing.T) {
	ctx := context.Background()
	service := NewService(nil)
	doc, err := service.OpenFontDemo(ctx)
	if err != nil {
		t.Fatal(err)
	}
	data, err := service.SourceBytes(doc.ID)
	if err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, data)
	hybrid, err := service.ExtractDocumentGlyphs(ctx, doc.ID, "MeridianBrand")
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, style := range hybrid.Styles {
		for _, glyph := range style.Glyphs {
			seen[glyph.Character] = true
		}
	}
	if len(doc.Pages) != 1 || len(seen) != 39 || len([]rune(ForgeCharacters))-len(seen) != 53 {
		t.Fatalf("Meridian demo has %d pages and %d distinct vector glyphs", len(doc.Pages), len(seen))
	}
	for _, style := range []domain.FontStyle{domain.FontRegular, domain.FontBold, domain.FontItalic} {
		if got := styleVariant(hybrid, style); len(got.Glyphs) < 30 || got.Stem <= 0 {
			t.Fatalf("unexpected %s glyph coverage: %d / %f", style, len(got.Glyphs), got.Stem)
		}
	}
	ctx, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := ExtractGlyphs(ctx, data, "MeridianBrand"); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled extraction error = %v", err)
	}
}

func TestEC28PDFiumFallbackRecoversEmbeddedPaths(t *testing.T) {
	ctx := context.Background()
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
	doc, err := service.OpenFontDemo(ctx)
	if err != nil {
		t.Fatal(err)
	}
	source := service.sources.get(doc.ID)
	testutil.Validate(t, source.data)
	audit, err := service.AuditDocumentFonts(ctx, doc.ID, nil)
	if err != nil || len(audit) != 1 || audit[0].Family != "MeridianBrand" || audit[0].Blocks == 0 || !audit[0].Embedded {
		t.Fatalf("audit did not count MeridianBrand text: %+v, %v", audit, err)
	}
	fallback, err := renderer.completeOutlines(ctx, source, domain.HybridFontFamily{Family: "MeridianBrand"})
	if err != nil {
		t.Fatal(err)
	}
	for _, variant := range fallback.Styles {
		for _, g := range variant.Glyphs {
			if g.Character == "M" {
				lo, hi := glyphBounds(g.Contours)
				if height := hi.Y - lo.Y; math.Abs(height-700) > 160 || g.Advance < 200 || g.Advance > 1500 {
					t.Fatalf("incorrect PDFium em normalization: height=%v advance=%v", height, g.Advance)
				}
				return
			}
		}
	}
	t.Fatal("PDFium fallback did not recover an embedded M outline")
}

func TestEC28ExtractsType3FontFromPDF(t *testing.T) {
	ctx := context.Background()
	doc, err := api.ReadContext(ctx, bytes.NewReader(testutil.Document(t)), configuration())
	if err != nil {
		t.Fatal(err)
	}
	if err := doc.EnsurePageCount(); err != nil {
		t.Fatal(err)
	}
	canvas := &exportCanvas{Context: ctx, doc: doc}
	outline, err := canvas.stream([]byte("610 0 0 0 600 700 d1\n30 40 400 600 re f"))
	if err != nil {
		t.Fatal(err)
	}
	resource, err := doc.IndRefForNewObject(types.Dict{
		"Type": types.Name("Font"), "Subtype": types.Name("Type3"), "Name": types.Name("ForgeType3"),
		"FontBBox":   types.Array{types.Integer(0), types.Integer(0), types.Integer(600), types.Integer(700)},
		"FontMatrix": types.Array{types.Float(.001), types.Integer(0), types.Integer(0), types.Float(.001), types.Integer(0), types.Integer(0)},
		"CharProcs":  types.Dict{"eacute": *outline},
		"Encoding":   types.Dict{"Type": types.Name("Encoding"), "Differences": types.Array{types.Integer(65), types.Name("eacute")}},
		"FirstChar":  types.Integer(65), "LastChar": types.Integer(65), "Widths": types.Array{types.Integer(610)},
	})
	if err != nil {
		t.Fatal(err)
	}
	page, _, attrs, err := doc.PageDict(ctx, 1, false)
	if err != nil {
		t.Fatal(err)
	}
	resources := attrs.Resources.Clone().(types.Dict)
	fonts, err := doc.DereferenceDict(resources["Font"])
	if err != nil || fonts == nil {
		t.Fatalf("fixture font resources: %v", err)
	}
	fonts = fonts.Clone().(types.Dict)
	fonts["ForgeType3"] = *resource
	resources["Font"] = fonts
	page["Resources"] = resources
	var output bytes.Buffer
	if err := api.WriteContext(ctx, doc, &output); err != nil {
		t.Fatal(err)
	}
	testutil.Validate(t, output.Bytes())
	family, err := ExtractGlyphs(ctx, output.Bytes(), "ForgeType3")
	if err != nil {
		t.Fatal(err)
	}
	glyphs := styleVariant(family, domain.FontRegular).Glyphs
	if len(glyphs) != 1 || glyphs[0].Character != "é" || glyphs[0].Advance != 610 {
		t.Fatalf("Type 3 Differences and CharProcs did not recover é: %+v", glyphs)
	}
}

func TestEC28Type3AndUnicodeFallbacks(t *testing.T) {
	got := readToUnicode([]byte(`
		2 beginbfchar
		<01> <00E9>
		<02> <D83DDE00>
		endbfchar
		2 beginbfrange
		<10> <12> <0041>
		<20> <21> [<20AC> <0043>]
		endbfrange
	`))
	for code, char := range map[int]rune{1: 'é', 2: '😀', 0x10: 'A', 0x12: 'C', 0x20: '€', 0x21: 'C'} {
		if got[code] != char {
			t.Errorf("CMap code %x = %q, want %q", code, got[code], char)
		}
	}
	type3 := parseCharProc([]byte("610 0 0 0 600 700 d1\n30 20 m 120 20 l 190 100 180 400 150 700 c 30 700 l h f\nq 1 0 0 1 30 10 cm 40 40 20 30 re f Q"))
	if type3.Advance != 610 || len(type3.Contours) != 2 || len(type3.Contours[0]) < 8 || glyphNameRune("eacute.alt") != 'é' {
		t.Fatalf("Type 3 vector extraction failed: %+v", type3)
	}
	if lo, _ := glyphBounds(type3.Contours[1:]); lo.X != 70 || lo.Y != 50 {
		t.Fatalf("Type 3 content transform was lost: %+v", lo)
	}
}
