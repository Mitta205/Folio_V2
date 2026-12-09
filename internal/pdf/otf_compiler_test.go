package pdf

import (
	"context"
	"testing"

	"Folio_V2/internal/domain"

	"golang.org/x/image/font"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/math/fixed"
)

func TestEC31CompilesOpenTypeStyleMetrics(t *testing.T) {
	family := domain.HybridFontFamily{Family: "Test Forge", Styles: []domain.StyleVariant{
		{Style: domain.FontRegular, Stem: 80, Glyphs: []glyph{
			{Character: "É", Advance: 600, Contours: []contour{rectangle(20, 0, 500, 700), rectangle(150, 730, 275, 775)}},
		}},
	}}
	for i, style := range fontStyles() {
		t.Run(string(style), func(t *testing.T) {
			asset, err := CompileHybrid(context.Background(), family, style, 0)
			if err != nil {
				t.Fatal(err)
			}
			if checksum := sfntChecksum(asset.Data); checksum != 0xB1B0AFBA {
				t.Fatalf("wrong OpenType checksum: %x", checksum)
			}
			program, err := sfnt.Parse(asset.Data)
			if err != nil {
				t.Fatal(err)
			}
			table := fontTables(asset.Data)["OS/2"]
			if got, want := big.Uint16(table[4:]), []uint16{400, 700, 400, 700}[i]; got != want {
				t.Fatalf("weight = %v, want %v", got, want)
			}
			if got, want := big.Uint16(table[62:]), []uint16{0x40, 0x20, 0x01, 0x21}[i]; got != want {
				t.Fatalf("fsSelection = %x, want %x", got, want)
			}
			notdef, err := program.LoadGlyph(nil, 0, fixed.I(1000), nil)
			if err != nil || len(notdef) == 0 {
				t.Fatalf(".notdef is unavailable: %v", err)
			}
			space, err := program.GlyphIndex(nil, ' ')
			if err != nil || space == 0 {
				t.Fatalf("space is not encoded: %v", err)
			}
			advance, err := program.GlyphAdvance(nil, space, fixed.I(1000), font.HintingNone)
			if err != nil || advance != fixed.I(288) {
				t.Fatalf("space advance = %v: %v", advance, err)
			}
			gid, err := program.GlyphIndex(nil, 'É')
			if err != nil || gid == 0 {
				t.Fatalf("accented outline is not encoded: %v", err)
			}
		})
	}
}
