package pdf

import (
	"context"
	"fmt"
	"maps"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
	"golang.org/x/image/font"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/math/fixed"
	"golang.org/x/text/encoding/charmap"
)

const forgeStandardCharacters = "0123456789!?\"'.,:;-+*/=()[]<>@#$%&€\\^`_{}|~éèàçü"
const ForgeCharacters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" + forgeStandardCharacters

// ExtractGlyphs reads outline programs and Type 3 CharProcs from all matching faces.
func ExtractGlyphs(ctx context.Context, data []byte, family string) (domain.HybridFontFamily, error) {
	faces, err := discoverFonts(ctx, data, true)
	if err != nil {
		return domain.HybridFontFamily{}, err
	}
	type extracted struct {
		style  domain.FontStyle
		glyphs []glyph
	}
	var outlines []extracted
	regularStems := map[string]float64{}
	familyKey := fontVariantKey(family)
	for i, key := range fontGroupKeys(faces) {
		face := faces[i]
		if key != familyKey && !sameFontFamily(face.family, family) {
			continue
		}
		glyphs, err := face.outlines(ctx)
		if err != nil {
			return domain.HybridFontFamily{}, err
		}
		outlines = append(outlines, extracted{face.style, glyphs})
		if face.style == domain.FontRegular {
			for _, g := range glyphs {
				stem := glyphStem(g)
				if current := regularStems[g.Character]; current == 0 || stem > 0 && stem < current {
					regularStems[g.Character] = stem
				}
			}
		}
	}
	return classifyOutlines(ctx, family, func(add func(domain.FontStyle, glyph)) {
		for _, face := range outlines {
			for _, g := range face.glyphs {
				add(classifyGlyph(g, face.style, regularStems[g.Character]), g)
			}
		}
	})
}

func classifyGlyph(g glyph, style domain.FontStyle, baseline float64) domain.FontStyle {
	stem := glyphStem(g)
	bold := style.Bold() || baseline > 0 && stem >= baseline*1.24 && stem-baseline >= 20
	// Naturally asymmetric glyphs such as A, L and 7 do not measure slant reliably.
	italic := style.Italic() || strings.Contains("HIMNOUilmnou0", g.Character) && glyphSlant(g) > .085
	return styleOf(bold, italic)
}

func classifyOutlines(ctx context.Context, family string, collect func(func(domain.FontStyle, glyph))) (domain.HybridFontFamily, error) {
	sets := map[domain.FontStyle]map[string]glyph{}
	for _, style := range fontStyles() {
		sets[style] = map[string]glyph{}
	}
	collect(func(style domain.FontStyle, g glyph) {
		if _, present := sets[style][g.Character]; !present {
			sets[style][g.Character] = g
		}
	})
	result := domain.HybridFontFamily{Family: family}
	for _, style := range fontStyles() {
		variant := domain.StyleVariant{Style: style, Glyphs: []glyph{}}
		for _, key := range slices.Sorted(maps.Keys(sets[style])) {
			variant.Glyphs = append(variant.Glyphs, sets[style][key])
		}
		variant.Stem = variantStem(variant.Glyphs)
		result.Styles = append(result.Styles, variant)
	}
	return result, ctx.Err()
}

func parseOutlineFont(data []byte) (*sfnt.Font, error) {
	parsed, err := sfnt.Parse(data)
	if err == nil || len(data) < 12 {
		return parsed, err
	}
	tables := fontTables(data)
	if len(tables["maxp"]) < 6 || tables["head"] == nil {
		return nil, err
	}
	// Some PDF subsets omit a cmap or retain offsets into the original font.
	if tables["cmap"] != nil {
		if rebuilt, err := sfnt.Parse(assembleSFNT(string(data[:4]), tables)); err == nil {
			return rebuilt, nil
		}
	}
	tables["cmap"] = otfCmap(map[rune]int{' ': 0})
	return sfnt.Parse(assembleSFNT(string(data[:4]), tables))
}

func (f pdfFont) outlines(ctx context.Context) ([]glyph, error) {
	if dictName(f.dict, "Subtype") == "Type3" {
		return f.type3Glyphs(ctx)
	}
	parsed, err := parseOutlineFont(f.program)
	if err != nil {
		return nil, nil
	}
	codes := f.characterCodes()
	buffer := &sfnt.Buffer{}
	result := []glyph{}
	for _, r := range slices.Sorted(maps.Keys(codes)) {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		index := f.fallbackGlyphIndex(parsed, buffer, codes[r])
		if index == 0 {
			standardIndex, err := parsed.GlyphIndex(buffer, r)
			if err != nil {
				continue
			}
			index = standardIndex
		}
		if index > 0 {
			if g, err := sfntGlyph(parsed, buffer, r, index); err == nil && len(g.Contours) > 0 {
				result = append(result, g)
			}
		}
	}
	return result, nil
}

func (f pdfFont) fallbackGlyphIndex(parsed *sfnt.Font, b *sfnt.Buffer, entry fontCode) sfnt.GlyphIndex {
	if entry.name != "" {
		for i := 1; i < parsed.NumGlyphs(); i++ {
			if name, err := parsed.GlyphName(b, sfnt.GlyphIndex(i)); err == nil && name == entry.name {
				return sfnt.GlyphIndex(i)
			}
		}
	}
	encoding := dictName(f.dict, "Encoding")
	if dictName(f.cid, "Subtype") != "CIDFontType2" || !entry.mapped || (encoding != "Identity-H" && encoding != "Identity-V") {
		return 0
	}
	index := entry.code
	if data := fontStream(f.doc, f.cid["CIDToGIDMap"]); len(data) > 0 {
		if index < 0 || index >= len(data)/2 {
			return 0
		}
		index = int(big.Uint16(data[index*2:]))
	}
	if index >= 0 && index < parsed.NumGlyphs() {
		return sfnt.GlyphIndex(index)
	}
	return 0
}

func sfntGlyph(parsed *sfnt.Font, b *sfnt.Buffer, r rune, index sfnt.GlyphIndex) (glyph, error) {
	segments, err := parsed.LoadGlyph(b, index, fixed.I(1000), nil)
	if err != nil {
		return glyph{}, err
	}
	var paths []contour
	var path contour
	for _, segment := range segments {
		a := point{X: float64(segment.Args[0].X) / 64, Y: -float64(segment.Args[0].Y) / 64}
		switch segment.Op {
		case sfnt.SegmentOpMoveTo:
			paths = finishContour(paths, path)
			path = contour{a}
		case sfnt.SegmentOpLineTo:
			path = append(path, a)
		case sfnt.SegmentOpQuadTo, sfnt.SegmentOpCubeTo:
			second := point{X: float64(segment.Args[1].X) / 64, Y: -float64(segment.Args[1].Y) / 64}
			controls := []point{a, second}
			if segment.Op == sfnt.SegmentOpCubeTo {
				controls = append(controls, point{X: float64(segment.Args[2].X) / 64, Y: -float64(segment.Args[2].Y) / 64})
			}
			path = flattenCurve(path, controls)
		}
	}
	advance, err := parsed.GlyphAdvance(b, index, fixed.I(1000), font.HintingNone)
	return glyph{Character: string(r), Advance: float64(advance) / 64, Contours: finishContour(paths, path), Source: "PDF"}, err
}

type fontCode struct {
	code   int
	name   string
	mapped bool
}

func (f pdfFont) characterCodes() map[rune]fontCode {
	result := map[rune]fontCode{}
	for _, r := range ForgeCharacters {
		code, _ := charmap.Windows1252.EncodeRune(r)
		result[r] = fontCode{code: int(code)}
	}
	dict := optionalDict(f.doc, f.dict["Encoding"])
	differences, err := f.doc.DereferenceArray(dict["Differences"])
	if err == nil {
		code := 0
		for _, item := range differences {
			switch value := item.(type) {
			case types.Integer:
				code = value.Value()
			case types.Name:
				if r := glyphNameRune(value.Value()); r != 0 {
					result[r] = fontCode{code: code, name: value.Value(), mapped: true}
				}
				code++
			}
		}
	}
	for code, r := range readToUnicode(fontStream(f.doc, f.dict["ToUnicode"])) {
		entry := result[r]
		entry.code, entry.mapped = code, true
		result[r] = entry
	}
	return result
}

func glyphNameRune(name string) rune {
	name, _, _ = strings.Cut(name, ".")
	if r, n := utf8.DecodeRuneInString(name); n == len(name) && n > 0 {
		return r
	}
	if strings.HasPrefix(name, "uni") && len(name) == 7 || strings.HasPrefix(name, "u") && len(name) >= 5 && len(name) <= 7 {
		hex := strings.TrimPrefix(strings.TrimPrefix(name, "uni"), "u")
		if code, err := strconv.ParseUint(hex, 16, 32); err == nil && utf8.ValidRune(rune(code)) {
			return rune(code)
		}
	}
	return map[string]rune{"space": ' ', "zero": '0', "one": '1', "two": '2', "three": '3', "four": '4', "five": '5',
		"six": '6', "seven": '7', "eight": '8', "nine": '9', "eacute": 'é', "egrave": 'è', "agrave": 'à', "ccedilla": 'ç',
		"udieresis": 'ü', "Euro": '€', "period": '.', "comma": ',', "hyphen": '-', "exclam": '!', "question": '?',
		"slash": '/', "colon": ':', "semicolon": ';', "quotedbl": '"', "quotesingle": '\'', "ampersand": '&',
		"numbersign": '#', "dollar": '$', "percent": '%', "asterisk": '*', "plus": '+', "equal": '=',
		"parenleft": '(', "parenright": ')', "bracketleft": '[', "bracketright": ']', "less": '<', "greater": '>',
		"at": '@', "aacute": 'á', "ecircumflex": 'ê', "edieresis": 'ë', "adieresis": 'ä', "odieresis": 'ö',
		"ntilde": 'ñ', "oslash": 'ø', "aring": 'å', "germandbls": 'ß', "AE": 'Æ', "ae": 'æ', "OE": 'Œ', "oe": 'œ'}[name]
}

var type3Token = regexp.MustCompile(`%[^\r\n]*|[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)|[a-zA-Z][a-zA-Z0-9*]*`)

func (f pdfFont) type3Glyphs(ctx context.Context) ([]glyph, error) {
	procs := optionalDict(f.doc, f.dict["CharProcs"])
	matrix := [6]float64{1, 0, 0, 1, 0, 0}
	if values, err := f.doc.DereferenceArray(f.dict["FontMatrix"]); err == nil && len(values) == 6 {
		for i, value := range values {
			number, err := f.doc.DereferenceNumber(value)
			if err != nil {
				return nil, fmt.Errorf("read Type 3 FontMatrix: %w", err)
			}
			matrix[i] = number * 1000
		}
	}
	var result []glyph
	for r, entry := range f.characterCodes() {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if data := fontStream(f.doc, procs[entry.name]); len(data) > 0 {
			g := parseCharProc(data)
			g.Character, g.Source = string(r), "PDF"
			g.Advance = math.Hypot(matrix[0], matrix[1]) * g.Advance
			for _, path := range g.Contours {
				for i, p := range path {
					path[i] = point{X: matrix[0]*p.X + matrix[2]*p.Y + matrix[4], Y: matrix[1]*p.X + matrix[3]*p.Y + matrix[5]}
				}
			}
			if len(g.Contours) > 0 {
				result = append(result, g)
			}
		}
	}
	return result, nil
}

func parseCharProc(data []byte) glyph {
	var result glyph
	var path contour
	var args []float64
	matrix := [6]float64{1, 0, 0, 1, 0, 0}
	var saved [][6]float64
	transform := func(x, y float64) point {
		return point{X: matrix[0]*x + matrix[2]*y + matrix[4], Y: matrix[1]*x + matrix[3]*y + matrix[5]}
	}
	for _, token := range type3Token.FindAllString(string(data), -1) {
		if strings.HasPrefix(token, "%") {
			continue
		}
		if number, err := strconv.ParseFloat(token, 64); err == nil {
			args = append(args, number)
			continue
		}
		switch {
		case (token == "d0" || token == "d1") && len(args) >= 2:
			result.Advance = args[0]
		case token == "q":
			saved = append(saved, matrix)
		case token == "Q" && len(saved) > 0:
			matrix = saved[len(saved)-1]
			saved = saved[:len(saved)-1]
		case token == "cm" && len(args) == 6:
			first, second := transform(args[0], args[1]), transform(args[2], args[3])
			origin := transform(args[4], args[5])
			matrix = [6]float64{first.X - matrix[4], first.Y - matrix[5], second.X - matrix[4], second.Y - matrix[5], origin.X, origin.Y}
		case token == "m" && len(args) == 2:
			result.Contours = finishContour(result.Contours, path)
			path = contour{transform(args[0], args[1])}
		case token == "l" && len(args) == 2:
			path = append(path, transform(args[0], args[1]))
		case token == "c" && len(args) == 6:
			path = flattenCurve(path, []point{transform(args[0], args[1]), transform(args[2], args[3]), transform(args[4], args[5])})
		case token == "v" && len(args) == 4 && len(path) > 0:
			path = flattenCurve(path, []point{path[len(path)-1], transform(args[0], args[1]), transform(args[2], args[3])})
		case token == "y" && len(args) == 4:
			end := transform(args[2], args[3])
			path = flattenCurve(path, []point{transform(args[0], args[1]), end, end})
		case token == "re" && len(args) == 4:
			x, y, w, h := args[0], args[1], args[2], args[3]
			result.Contours = finishContour(result.Contours, path)
			path = contour{transform(x, y), transform(x+w, y), transform(x+w, y+h), transform(x, y+h)}
		case token == "h" || strings.Contains(" f f* F B B* b b* S s n ", " "+token+" "):
			result.Contours = finishContour(result.Contours, path)
			path = nil
		}
		args = args[:0]
	}
	result.Contours = finishContour(result.Contours, path)
	return result
}
