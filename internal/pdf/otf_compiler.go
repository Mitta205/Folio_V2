package pdf

import (
	"context"
	"fmt"
	"maps"
	"math"
	"math/bits"
	"slices"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"Folio_V2/internal/domain"

	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/goitalic"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/sfnt"
)

// CompileHybrid produces a standalone OpenType font with TrueType outlines.
func CompileHybrid(ctx context.Context, family domain.HybridFontFamily, style domain.FontStyle, thickness float64) (domain.FontAsset, error) {
	if !slices.Contains(fontStyles(), style) || math.IsNaN(thickness) || thickness < -20 || thickness > 40 {
		return domain.FontAsset{}, fmt.Errorf("invalid Hybrid font style or stroke thickness")
	}
	if strings.TrimSpace(family.Family) == "" || len(family.Family) > 160 {
		return domain.FontAsset{}, fmt.Errorf("invalid Hybrid font family")
	}
	variant := buildVariant(family, style, thickness)
	if len(variant.Glyphs) == 0 {
		return domain.FontAsset{}, fmt.Errorf("extract vector glyphs before compiling")
	}
	data, err := compileOTF(ctx, family.Family, variant)
	if err != nil {
		return domain.FontAsset{}, err
	}
	return domain.FontAsset{
		StudioFont: domain.StudioFont{Family: family.Family, Name: fontPostScript(family.Family, style), Style: style, Format: "otf", Hybrid: true},
		Data:       data,
	}, nil
}

func fontPostScript(family string, style domain.FontStyle) string {
	name := strings.Map(func(r rune) rune {
		if r < 128 && (unicode.IsLetter(r) || unicode.IsDigit(r) || r == '-') {
			return r
		}
		return -1
	}, family)
	if name == "" {
		name = "FolioHybrid"
	}
	return name[:min(48, len(name))] + "-" + strings.ReplaceAll(string(style), " ", "")
}

type otfGlyphs struct {
	codes                 map[rune]int
	glyf, loca, hmtx      []byte
	lo, hi                point
	maxPoints, maxPaths   int
	maxAdvance, maxExtent int
	minLeft, minRight     int
	totalAdvance, count   int
}

func compileOTF(ctx context.Context, family string, variant domain.StyleVariant) ([]byte, error) {
	if len(variant.Glyphs) > 4096 {
		return nil, fmt.Errorf("too many glyphs in Hybrid font")
	}
	g := otfGlyphs{codes: map[rune]int{}}
	missing := contour{{X: 45, Y: 0}, {X: 45, Y: 700}, {X: 550, Y: 700}, {X: 550, Y: 0}}
	hole := contour{{X: 100, Y: 60}, {X: 495, Y: 60}, {X: 495, Y: 640}, {X: 100, Y: 640}}
	if err := g.add(glyph{Advance: 600, Contours: []contour{missing, hole}}); err != nil {
		return nil, err
	}
	for _, glyph := range variant.Glyphs {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		r, n := utf8.DecodeRuneInString(glyph.Character)
		if n != len(glyph.Character) || !utf8.ValidRune(r) || r <= ' ' || g.codes[r] != 0 {
			continue
		}
		g.codes[r] = g.count
		if err := g.add(glyph); err != nil {
			return nil, err
		}
	}
	average := g.totalAdvance / g.count
	if g.count > 1 {
		average = (g.totalAdvance - 600) / (g.count - 1)
	}
	g.codes[' '] = g.count
	if err := g.add(glyph{Advance: float64(average) * .48}); err != nil {
		return nil, err
	}
	g.loca = big.AppendUint32(g.loca, uint32(len(g.glyf)))
	return assembleSFNT("\x00\x01\x00\x00", otfTables(family, variant.Style, average, g)), nil
}

func (g *otfGlyphs) add(glyph glyph) error {
	if math.IsNaN(glyph.Advance) || glyph.Advance < 0 || glyph.Advance > 12000 || len(glyph.Contours) > 1000 {
		return fmt.Errorf("invalid glyph metrics for %q", glyph.Character)
	}
	g.loca = big.AppendUint32(g.loca, uint32(len(g.glyf)))
	var paths []contour
	points := 0
	for _, path := range glyph.Contours {
		if len(path) >= 3 {
			paths = append(paths, path)
			points += len(path)
		}
	}
	if points > 12000 {
		return fmt.Errorf("too many outline points for %q", glyph.Character)
	}
	lo, hi := point{}, point{}
	if len(paths) > 0 {
		lo, hi = glyphBounds(paths)
		for _, path := range paths {
			for _, p := range path {
				if math.IsNaN(p.X) || math.IsNaN(p.Y) || math.Abs(p.X) > 12000 || math.Abs(p.Y) > 12000 {
					return fmt.Errorf("invalid outline point for %q", glyph.Character)
				}
			}
		}
		g.glyf = append(g.glyf, simpleGlyf(trueTypeWinding(paths), points, lo, hi)...)
	}
	advance, left, right := int(math.Round(glyph.Advance)), int(math.Round(lo.X)), int(math.Round(hi.X))
	g.hmtx = appendWords(g.hmtx, advance, left)
	g.lo.X, g.lo.Y, g.hi.X, g.hi.Y = min(g.lo.X, lo.X), min(g.lo.Y, lo.Y), max(g.hi.X, hi.X), max(g.hi.Y, hi.Y)
	g.maxPoints, g.maxPaths = max(g.maxPoints, points), max(g.maxPaths, len(paths))
	g.maxAdvance, g.maxExtent = max(g.maxAdvance, advance), max(g.maxExtent, right)
	g.minLeft, g.minRight = min(g.minLeft, left), min(g.minRight, advance-right)
	g.totalAdvance += advance
	g.count++
	return nil
}

func simpleGlyf(paths []contour, count int, lo, hi point) []byte {
	out := appendWords(nil, len(paths), int(math.Round(lo.X)), int(math.Round(lo.Y)), int(math.Round(hi.X)), int(math.Round(hi.Y)))
	end := -1
	for _, path := range paths {
		end += len(path)
		out = appendWords(out, end)
	}
	out = appendWords(out, 0)
	out = append(out, bytesRepeat(1, count)...)
	var x, y []byte
	lastX, lastY := 0, 0
	for _, path := range paths {
		for _, p := range path {
			nextX, nextY := int(math.Round(p.X)), int(math.Round(p.Y))
			x, y = appendWords(x, nextX-lastX), appendWords(y, nextY-lastY)
			lastX, lastY = nextX, nextY
		}
	}
	out = append(append(out, x...), y...)
	return append(out, make([]byte, (4-len(out)%4)%4)...)
}

func bytesRepeat(value byte, count int) []byte {
	data := make([]byte, count)
	for i := range data {
		data[i] = value
	}
	return data
}

func appendWords(data []byte, values ...int) []byte {
	for _, value := range values {
		data = big.AppendUint16(data, uint16(value))
	}
	return data
}

func otfTables(family string, style domain.FontStyle, average int, g otfGlyphs) map[string][]byte {
	head, hhea, maxp, post := make([]byte, 54), make([]byte, 36), make([]byte, 32), make([]byte, 32)
	for _, table := range [][]byte{head, hhea, maxp} {
		big.PutUint32(table, 0x10000)
	}
	big.PutUint32(head[4:], 0x10000)
	big.PutUint32(head[12:], 0x5F0F3CF5)
	big.PutUint16(head[16:], 3)
	big.PutUint16(head[18:], 1000)
	copy(head[36:], appendWords(nil, int(math.Floor(g.lo.X)), int(math.Floor(g.lo.Y)), int(math.Ceil(g.hi.X)), int(math.Ceil(g.hi.Y))))
	mac, selection, weight := 0, 0, 400
	if style.Bold() {
		mac, selection, weight = mac|1, selection|0x20, 700
	}
	if style.Italic() {
		mac, selection = mac|2, selection|1
	}
	if mac == 0 {
		selection = 0x40
	}
	copy(head[44:], appendWords(nil, mac, 8, 2, 1))
	ascent, descent := max(800, int(math.Ceil(g.hi.Y))), min(-200, int(math.Floor(g.lo.Y)))
	caretRun := 0
	if style.Italic() {
		caretRun = 200
		big.PutUint32(post[4:], uint32(0xfff4b333))
	}
	copy(hhea[4:], appendWords(nil, ascent, descent, 0, g.maxAdvance, g.minLeft, g.minRight, g.maxExtent, 1000, caretRun))
	big.PutUint16(hhea[34:], uint16(g.count))
	copy(maxp[4:], appendWords(nil, g.count, g.maxPoints, g.maxPaths, 0, 0, 1))
	big.PutUint32(post, 0x30000)
	copy(post[8:], appendWords(nil, -100, 50))
	return map[string][]byte{"head": head, "hhea": hhea, "maxp": maxp, "post": post,
		"glyf": g.glyf, "loca": g.loca, "hmtx": g.hmtx, "cmap": otfCmap(g.codes),
		"name": otfNames(family, style), "OS/2": otfMetrics(weight, selection, average, ascent, descent, g.codes)}
}

func otfMetrics(weight, selection, average, ascent, descent int, codes map[rune]int) []byte {
	table := make([]byte, 96)
	copy(table, appendWords(nil, 4, average, weight, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 250, 0))
	big.PutUint32(table[42:], 1) // Basic Latin
	copy(table[58:], "FLIO")
	chars := slices.Sorted(maps.Keys(codes))
	copy(table[62:], appendWords(nil, selection, int(chars[0]), int(min(chars[len(chars)-1], 0xffff)),
		ascent, descent, 0, ascent, -descent))
	copy(table[86:], appendWords(nil, 500, 700, 0, 32, 1))
	return table
}

func otfNames(family string, style domain.FontStyle) []byte {
	var records, stringsData []byte
	for _, id := range []int{1, 2, 3, 4, 5, 6, 16, 17} {
		values := map[int]string{1: family, 2: string(style), 3: fontPostScript(family, style),
			4: family + " " + string(style), 5: "Version 1.0", 6: fontPostScript(family, style), 16: family, 17: string(style)}
		words := utf16.Encode([]rune(values[id]))
		records = appendWords(records, 3, 1, 0x409, id, 2*len(words), len(stringsData))
		for _, word := range words {
			stringsData = big.AppendUint16(stringsData, word)
		}
	}
	return slices.Concat(appendWords(nil, 0, 8, 6+len(records)), records, stringsData)
}

func otfCmap(codes map[rune]int) []byte {
	chars := slices.Sorted(maps.Keys(codes))
	out := appendWords(nil, 0, 2, 0, 4, 0, 20, 3, 10, 0, 20)
	out = appendWords(out, 12, 0)
	out = big.AppendUint32(out, uint32(16+12*len(chars)))
	out = big.AppendUint32(out, 0)
	out = big.AppendUint32(out, uint32(len(chars)))
	for _, r := range chars {
		out = big.AppendUint32(out, uint32(r))
		out = big.AppendUint32(out, uint32(r))
		out = big.AppendUint32(out, uint32(codes[r]))
	}
	return out
}

func sfntChecksum(data []byte) uint32 {
	var result uint32
	for len(data) >= 4 {
		result += big.Uint32(data)
		data = data[4:]
	}
	var tail [4]byte
	copy(tail[:], data)
	return result + big.Uint32(tail[:])
}

func assembleSFNT(signature string, tables map[string][]byte) []byte {
	keys := slices.Sorted(maps.Keys(tables))
	power := bits.Len(uint(len(keys))) - 1
	searchRange := 16 << power
	out := appendWords([]byte(signature), len(keys), searchRange, power, 16*len(keys)-searchRange)
	out = append(out, make([]byte, 16*len(keys))...)
	head := 0
	for i, tag := range keys {
		table := tables[tag]
		if tag == "head" && len(table) >= 12 {
			head, table = len(out), slices.Clone(table)
			clear(table[8:12])
		}
		row := out[12+i*16:][:16]
		copy(row, tag)
		big.PutUint32(row[4:], sfntChecksum(table))
		big.PutUint32(row[8:], uint32(len(out)))
		big.PutUint32(row[12:], uint32(len(table)))
		out = append(out, table...)
		out = append(out, make([]byte, (4-len(out)%4)%4)...)
	}
	if head > 0 {
		big.PutUint32(out[head+8:], 0xB1B0AFBA-sfntChecksum(out))
	}
	return out
}

const demoCharacters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!&?"

// OpenFontDemo creates the one-page MeridianBrand subset demo.
func (s *Service) OpenFontDemo(ctx context.Context) (*domain.StudioDocument, error) {
	const family = "MeridianBrand"
	sources := []struct {
		style domain.FontStyle
		data  []byte
	}{{domain.FontRegular, goregular.TTF}, {domain.FontBold, gobold.TTF}, {domain.FontItalic, goitalic.TTF}}
	assets := []domain.FontAsset{}
	for _, source := range sources {
		parsed, err := sfnt.Parse(source.data)
		if err != nil {
			return nil, err
		}
		variant := domain.StyleVariant{Style: source.style}
		for _, character := range demoCharacters {
			index, err := parsed.GlyphIndex(nil, character)
			if err != nil {
				return nil, err
			}
			g, err := sfntGlyph(parsed, nil, character, index)
			if err != nil {
				return nil, err
			}
			variant.Glyphs = append(variant.Glyphs, g)
		}
		data, err := compileOTF(ctx, family, variant)
		if err != nil {
			return nil, err
		}
		assets = append(assets, domain.FontAsset{StudioFont: domain.StudioFont{Family: family, Style: source.style, Name: fontPostScript(family, source.style)}, Data: data})
	}
	state := domain.DocumentState{Pages: []domain.PageRef{{ID: "meridian"}}}
	for i, line := range []string{"MERIDIAN BRAND GUIDELINES", demoCharacters, "DESIGN & IDENTITY"} {
		face := sources[i].style
		state.TextEdits = append(state.TextEdits, domain.TextBlock{PageID: "meridian", IsModified: true, Text: line,
			Rect: domain.RectPt{X: 48, Y: 86 + 86*float64(i), W: 520, H: 64}, BackgroundMode: domain.BgNone,
			Style: domain.TextStyle{Font: family, FontSize: []float64{27, 21, 21}[i], Ink: "#18243B", LineHeight: 1.25, Bold: face.Bold(), Italic: face.Italic()},
		})
	}
	exportContext := WithFontLibrary(ctx, func() ([]domain.FontAsset, error) { return assets, nil })
	data, err := Export(exportContext, state, state.Pages, nil)
	if err != nil {
		return nil, fmt.Errorf("create MeridianBrand demo: %w", err)
	}
	return s.open(ctx, "Meridian Brand Guidelines.pdf", data)
}
