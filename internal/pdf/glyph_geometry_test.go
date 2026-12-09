package pdf

import (
	"math"
	"reflect"
	"slices"
	"testing"

	"Folio_V2/internal/domain"

	"golang.org/x/image/font/sfnt"
)

func TestFillStandardGlyphsPreservesRecoveredOutlines(t *testing.T) {
	recovered := glyph{Character: "!", Advance: 200, Source: "PDF", Contours: []contour{rectangle(40, 0, 120, 600)}}
	family := domain.HybridFontFamily{Family: "Test", Styles: []domain.StyleVariant{
		{Style: domain.FontBold, Stem: 80, Glyphs: []glyph{recovered}},
	}}
	filled, err := FillStandardGlyphs(family)
	if err != nil {
		t.Fatal(err)
	}
	standard := styleVariant(filled, domain.FontRegular).Glyphs
	if len(family.Styles) != 1 || len(standard) != len([]rune(forgeStandardCharacters))-1 ||
		!reflect.DeepEqual(styleVariant(filled, domain.FontBold).Glyphs, []glyph{recovered}) {
		t.Fatal("standard outlines changed the input or replaced a recovered symbol")
	}
	for _, g := range standard {
		if g.Source != "Standard" || g.Character == "!" || len(g.Contours) == 0 || g.Advance <= 0 {
			t.Fatalf("invalid standard glyph %q", g.Character)
		}
	}
	refilled, err := FillStandardGlyphs(filled)
	if err != nil || !reflect.DeepEqual(refilled, filled) {
		t.Fatalf("filling the same family again changed the outlines: %v", err)
	}
	asset, err := CompileHybrid(t.Context(), filled, domain.FontBoldItalic, 0)
	if err != nil {
		t.Fatal(err)
	}
	font, err := sfnt.Parse(asset.Data)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range forgeStandardCharacters {
		if id, err := font.GlyphIndex(nil, r); err != nil || id == 0 {
			t.Fatalf("compiled font is missing %q: %v", r, err)
		}
	}
	if id, err := font.GlyphIndex(nil, 'a'); err != nil || id != 0 {
		t.Fatalf("standard glyphs unexpectedly filled the missing letter 'a': %v", err)
	}
}

func TestFillStandardGlyphsRequiresRecoveredOutlines(t *testing.T) {
	family := domain.HybridFontFamily{Family: "Test"}
	filled, err := FillStandardGlyphs(family)
	if err != nil || !reflect.DeepEqual(filled, family) {
		t.Fatalf("empty extraction was changed: %+v, %v", filled, err)
	}
}

func rectangle(x1, y1, x2, y2 float64) contour {
	return contour{{X: x1, Y: y1}, {X: x2, Y: y1}, {X: x2, Y: y2}, {X: x1, Y: y2}}
}

func TestEC29MeasuresStemAndSlant(t *testing.T) {
	regular := glyph{Character: "I", Advance: 210, Contours: []contour{rectangle(40, 0, 120, 700)}}
	bold := glyph{Character: "I", Advance: 230, Contours: []contour{rectangle(40, 0, 150, 700)}}
	if stem := glyphStem(regular); stem != 80 || classifyGlyph(regular, domain.FontRegular, stem) != domain.FontRegular ||
		classifyGlyph(bold, domain.FontRegular, stem) != domain.FontBold {
		t.Fatalf("regular and bold stem classification failed: %v / %v", stem, glyphStem(bold))
	}
	italic := adjustGlyph(regular, 0, .20)
	if slope := glyphSlant(italic); math.Abs(slope-.2) > .01 || classifyGlyph(italic, domain.FontRegular, 80) != domain.FontItalic {
		t.Fatalf("italic slant = %.3f", slope)
	}
}

func TestEC30OffsetPreservesCounterAcrossWinding(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		outer, hole := rectangle(0, 0, 200, 300), rectangle(40, 40, 160, 260)
		if reverse {
			slices.Reverse(outer)
			slices.Reverse(hole)
		}
		g := glyph{Character: "O", Contours: []contour{outer, hole}}
		canonical := trueTypeWinding(g.Contours)
		if signedPolygonArea(canonical[0]) >= 0 || signedPolygonArea(canonical[1]) <= 0 {
			t.Fatalf("compiler winding did not retain the O counter: %v", canonical)
		}
		thick := adjustGlyph(g, 40, 0)
		if math.Abs(signedPolygonArea(thick.Contours[0])) <= math.Abs(signedPolygonArea(outer)) ||
			math.Abs(signedPolygonArea(thick.Contours[1])) >= math.Abs(signedPolygonArea(hole)) ||
			signedPolygonArea(thick.Contours[1])*signedPolygonArea(hole) <= 0 ||
			!pointInPolygon(point{X: 100, Y: 150}, thick.Contours[1]) {
			t.Fatalf("O counter collapsed for reverse=%v: %v", reverse, thick.Contours)
		}
	}
	stem := rectangle(0, 0, 10, 500)
	shrunk := offsetContour(stem, -20)
	lo, hi := glyphBounds([]contour{shrunk})
	if span := hi.X - lo.X; math.Abs(span-3.2) > .001 {
		t.Fatalf("negative stroke clamp left a %.3f-unit stem", span)
	}
}

func TestEC31CalibratesAndDerivesVariants(t *testing.T) {
	family := domain.HybridFontFamily{Family: "Test", Styles: []domain.StyleVariant{
		{Style: domain.FontBoldItalic, Stem: 100, Glyphs: []glyph{
			adjustGlyph(glyph{Character: "I", Advance: 150, Contours: []contour{rectangle(0, 0, 100, 700)}}, 0, .20),
		}},
		{Style: domain.FontBold, Stem: 115}, {Style: domain.FontRegular, Stem: 90},
	}}
	if delta := boldDelta(family); delta != 25 {
		t.Fatalf("incorrect measured bold delta: %v", delta)
	}
	regular, err := DeriveRegular(family)
	glyphs := styleVariant(regular, domain.FontRegular).Glyphs
	if err != nil || len(glyphs) != 1 || glyphs[0].Source != "Derived" || math.Abs(glyphSlant(glyphs[0])) > .01 {
		t.Fatalf("could not derive an upright face: %+v, %v", glyphs, err)
	}
}
