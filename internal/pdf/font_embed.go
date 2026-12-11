package pdf

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"
	"unicode/utf16"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
	"golang.org/x/image/font"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/math/fixed"
)

type embeddedChar struct {
	cid, gid uint16
	width    float64
}

type embeddedFace struct {
	ref      *types.IndirectRef
	chars    map[rune]embeddedChar
	outlines map[rune]sfnt.Segments
}

func selectExportAsset(assets []domain.FontAsset, key exportFace) *domain.FontAsset {
	var best *domain.FontAsset
	score := -1
	for i := range assets {
		candidate := &assets[i]
		if !matchesFont(key.name, candidate.StudioFont) {
			continue
		}
		next := 0
		if candidate.Style == domain.FontRegular {
			next++
		}
		if candidate.Style == key.style {
			next += 2
		}
		if sameFontFamily(key.name, candidate.Family) || sameFontFamily(key.name, candidate.Name) {
			next += 4
		}
		if next > score {
			best, score = candidate, next
		}
	}
	return best
}

func embeddingChars(ctx context.Context, parsed *sfnt.Font, text string) (map[rune]embeddedChar, error) {
	seen := map[rune]bool{' ': true}
	for _, r := range text {
		if r >= 32 && r != 127 {
			seen[r] = true
		}
	}
	if len(seen) > 65534 {
		return nil, fmt.Errorf("too many distinct characters for one embedded face")
	}
	b := &sfnt.Buffer{}
	chars := make(map[rune]embeddedChar, len(seen))
	for slot, r := range slices.Sorted(maps.Keys(seen)) {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		gid, err := parsed.GlyphIndex(b, r)
		if err != nil {
			return nil, err
		}
		advance, err := parsed.GlyphAdvance(b, gid, fixed.I(1000), font.HintingNone)
		if err != nil {
			return nil, err
		}
		chars[r] = embeddedChar{uint16(slot + 1), uint16(gid), float64(advance) / 64}
	}
	return chars, nil
}

func embedStudioFont(ctx context.Context, doc *model.Context, asset domain.FontAsset, text string) (*embeddedFace, error) {
	data := asset.Data
	parsed, err := sfnt.Parse(data)
	if err != nil {
		return nil, err
	}
	if string(data[:4]) == "OTTO" {
		data, err = convertCFFForPDF(ctx, parsed, asset, text)
		if err != nil {
			return nil, err
		}
		parsed, err = sfnt.Parse(data)
		if err != nil {
			return nil, err
		}
	}
	chars, err := embeddingChars(ctx, parsed, text)
	if err != nil {
		return nil, err
	}
	canvas := &exportCanvas{Context: ctx, doc: doc}
	name := types.Name(asset.Name)
	if name == "" {
		name = types.Name(fontPostScript(asset.Family, asset.Style))
	}
	descriptor, err := embeddedDescriptor(canvas, parsed, name, data, asset.Style)
	if err != nil {
		return nil, err
	}
	descendant, toUnicode, err := embeddedCIDFont(canvas, name, descriptor, chars)
	if err != nil {
		return nil, err
	}
	ref, err := doc.IndRefForNewObject(types.Dict{
		"Type": types.Name("Font"), "Subtype": types.Name("Type0"), "BaseFont": name,
		"Encoding": types.Name("Identity-H"), "DescendantFonts": types.Array{*descendant}, "ToUnicode": *toUnicode,
	})
	return &embeddedFace{ref: ref, chars: chars}, err
}

func embeddedDescriptor(p *exportCanvas, parsed *sfnt.Font, name types.Name, data []byte, style domain.FontStyle) (*types.IndirectRef, error) {
	bounds, err := parsed.Bounds(nil, fixed.I(1000), font.HintingNone)
	if err != nil {
		return nil, err
	}
	program, err := p.doc.NewStreamDictForBuf(data)
	if err != nil {
		return nil, err
	}
	program.InsertInt("Length1", len(data))
	if err := program.Encode(); err != nil {
		return nil, err
	}
	file, err := p.doc.IndRefForNewObject(*program)
	if err != nil {
		return nil, err
	}
	ascent, descent := types.Float(-float64(bounds.Min.Y)/64), types.Float(-float64(bounds.Max.Y)/64)
	flags, angle := 4, 0
	if style.Italic() {
		flags, angle = flags|64, -11
	}
	return p.doc.IndRefForNewObject(types.Dict{
		"Type": types.Name("FontDescriptor"), "FontName": name, "Flags": types.Integer(flags),
		"FontBBox":    types.Array{types.Float(float64(bounds.Min.X) / 64), descent, types.Float(float64(bounds.Max.X) / 64), ascent},
		"ItalicAngle": types.Integer(angle), "Ascent": ascent, "Descent": descent,
		"CapHeight": types.Integer(700), "StemV": types.Integer(80), "FontFile2": *file,
	})
}

func embeddedCIDFont(p *exportCanvas, name types.Name, descriptor *types.IndirectRef, chars map[rune]embeddedChar) (*types.IndirectRef, *types.IndirectRef, error) {
	widths := make(types.Array, len(chars))
	gids := make([]byte, 2*(len(chars)+1))
	for _, char := range chars {
		widths[char.cid-1] = types.Float(char.width)
		big.PutUint16(gids[2*int(char.cid):], char.gid)
	}
	mapping, err := p.stream(gids)
	if err != nil {
		return nil, nil, err
	}
	toUnicode, err := p.stream(embeddedCMap(chars))
	if err != nil {
		return nil, nil, err
	}
	descendant, err := p.doc.IndRefForNewObject(types.Dict{
		"Type": types.Name("Font"), "Subtype": types.Name("CIDFontType2"), "BaseFont": name, "FontDescriptor": *descriptor,
		"CIDSystemInfo": types.Dict{"Registry": types.StringLiteral("Adobe"), "Ordering": types.StringLiteral("Identity"), "Supplement": types.Integer(0)},
		"CIDToGIDMap":   *mapping, "W": types.Array{types.Integer(1), widths},
	})
	return descendant, toUnicode, err
}

func embeddedCMap(chars map[rune]embeddedChar) []byte {
	var cmap strings.Builder
	cmap.WriteString("/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n")
	cmap.WriteString("/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n")
	cmap.WriteString("/CMapName /FolioUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n")
	for batch := range slices.Chunk(slices.Sorted(maps.Keys(chars)), 100) {
		fmt.Fprintf(&cmap, "%d beginbfchar\n", len(batch))
		for _, r := range batch {
			fmt.Fprintf(&cmap, "<%04X> <", chars[r].cid)
			for _, word := range utf16.Encode([]rune{r}) {
				fmt.Fprintf(&cmap, "%04X", word)
			}
			cmap.WriteString(">\n")
		}
		cmap.WriteString("endbfchar\n")
	}
	cmap.WriteString("endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n")
	return []byte(cmap.String())
}

func convertCFFForPDF(ctx context.Context, parsed *sfnt.Font, asset domain.FontAsset, text string) ([]byte, error) {
	mapping, err := embeddingChars(ctx, parsed, text)
	if err != nil {
		return nil, err
	}
	variant := domain.StyleVariant{Style: asset.Style}
	b := &sfnt.Buffer{}
	for _, r := range slices.Sorted(maps.Keys(mapping)) {
		char := mapping[r]
		if char.gid == 0 || r == ' ' {
			continue
		}
		g, err := sfntGlyph(parsed, b, r, sfnt.GlyphIndex(char.gid))
		if err != nil {
			return nil, fmt.Errorf("convert CFF outline for %q: %w", r, err)
		}
		variant.Glyphs = append(variant.Glyphs, g)
	}
	return compileOTF(ctx, asset.Family, variant)
}

func (face *embeddedFace) encode(text string, spacing float64) string {
	var result strings.Builder
	result.WriteByte('<')
	for _, r := range text {
		fmt.Fprintf(&result, "%04X", face.chars[r].cid)
		if r == ' ' && spacing != 0 {
			fmt.Fprintf(&result, "> %.6f <", -spacing)
		}
	}
	result.WriteByte('>')
	return result.String()
}

func (face *embeddedFace) lines(text string, style domain.TextStyle, limit float64) []exportLine {
	var result []exportLine
	text = strings.NewReplacer("\r\n", "\n", "\r", "\n", "\t", " ").Replace(text)
	for _, paragraph := range strings.Split(text, "\n") {
		if paragraph == "" {
			result = append(result, exportLine{})
			continue
		}
		pending := []rune(paragraph)
		for len(pending) > 0 {
			end, breakAt, width, breakWidth := 0, 0, 0.0, 0.0
			for end < len(pending) {
				r := pending[end]
				next := face.chars[r].width*style.FontSize/1000 + style.LetterSpacing
				if end > 0 && width+next-style.LetterSpacing > limit {
					break
				}
				if r == ' ' && end > 0 {
					breakAt, breakWidth = end, width
				}
				width += next
				end++
			}
			if end < len(pending) && breakAt > 0 && pending[end] != ' ' {
				end, width = breakAt, breakWidth
			}
			line := string(pending[:end])
			pending = pending[end:]
			for len(pending) > 0 && pending[0] == ' ' {
				pending = pending[1:]
			}
			result = append(result, exportLine{line, max(0, width-style.LetterSpacing), len(pending) > 0})
		}
	}
	return result
}

func prepareExportFonts(ctx context.Context, doc *model.Context, blocks []domain.TextBlock) (map[exportFace]*embeddedFace, error) {
	if len(blocks) == 0 {
		return nil, nil
	}
	var assets []domain.FontAsset
	if load, ok := ctx.Value(fontLibraryKey{}).(func() ([]domain.FontAsset, error)); ok {
		var err error
		assets, err = load()
		if err != nil {
			return nil, fmt.Errorf("load Studio fonts for PDF: %w", err)
		}
	}
	locals := sync.OnceValue(func() localFontIndex { return scanLocalFonts(ctx, localFontDirs()) })
	type faceText struct {
		key          exportFace
		asset        *domain.FontAsset
		documentFont bool
		text         strings.Builder
	}
	byStyle := map[exportFace]*faceText{}
	var ordered []*faceText
	for _, block := range blocks {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if !block.IsModified || block.Text == "" {
			continue
		}
		key := exportFaceFor(block.Style)
		face, seen := byStyle[key]
		if !seen {
			face = &faceText{key: key, asset: selectExportAsset(assets, key)}
			byStyle[key] = face
			ordered = append(ordered, face)
		}
		face.documentFont = face.documentFont || block.IsOriginal ||
			(block.Style.RawName != "" && stripFontSubset(block.Style.RawName) == block.Style.Font)
		face.text.WriteString(block.Text)
	}
	faces := make(map[exportFace]*embeddedFace, len(ordered))
	for _, pending := range ordered {
		var face *embeddedFace
		var err error
		switch {
		case pending.asset != nil:
			face, err = embedStudioFont(ctx, doc, *pending.asset, pending.text.String())
		case pending.documentFont && shouldResolveLocal(pending.key.name):
			local := locals().match(pending.key.name)
			if local == nil {
				continue
			}
			face, err = local.export(ctx, doc, pending.text.String())
		default:
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("export font %s: %w", stripFontSubset(pending.key.name), err)
		}
		faces[pending.key] = face
	}
	return faces, ctx.Err()
}
