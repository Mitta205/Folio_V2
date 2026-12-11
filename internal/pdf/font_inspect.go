package pdf

import (
	"bytes"
	"cmp"
	"context"
	"encoding/binary"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf16"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
	"golang.org/x/text/encoding/charmap"
)

var fontSuffix = regexp.MustCompile(`(?i)([-,_ ](?:blk|lt|med|bd|obl|ital)|[-,_ ]?(identity-[hv]|winansi(?:encoding)?|macroman(?:encoding)?|unicode|bold[ -]?(italic|oblique)|semibold|demibold|extrabold|bold|italic|oblique|regular|roman|medium|light|black|psmt|mt))$`)

func fontFamily(name string) string {
	name = stripFontSubset(name)
	for range 4 {
		if strings.EqualFold(name, "Times New Roman") {
			return name
		}
		name = fontSuffix.ReplaceAllString(name, "")
	}
	return strings.Trim(strings.ReplaceAll(name, "_", " "), " -,")
}

var big = binary.BigEndian

func fontTables(data []byte) map[string][]byte {
	return fontTablesAt(data, 0)
}

func fontTablesAt(data []byte, offset uint32) map[string][]byte {
	tables := map[string][]byte{}
	if uint64(offset)+12 > uint64(len(data)) {
		return tables
	}
	directory := data[offset:]
	count := min(int(big.Uint16(directory[4:])), (len(directory)-12)/16)
	for i := range count {
		row := directory[12+i*16:][:16]
		start, size := uint64(big.Uint32(row[8:])), uint64(big.Uint32(row[12:]))
		if start+size <= uint64(len(data)) {
			tables[string(row[:4])] = data[start : start+size]
		}
	}
	return tables
}

func fontNames(table []byte) map[uint16]string {
	names, priorities := map[uint16]string{}, map[uint16]int{}
	if len(table) < 6 {
		return names
	}
	count := min(int(big.Uint16(table[2:])), (len(table)-6)/12)
	base := int(big.Uint16(table[4:]))
	for i := range count {
		row := table[6+i*12:][:12]
		platform, language, id := big.Uint16(row), big.Uint16(row[4:]), big.Uint16(row[6:])
		start, size := base+int(big.Uint16(row[10:])), int(big.Uint16(row[8:]))
		if size == 0 || start < base || start+size > len(table) {
			continue
		}
		value, priority := decodeFontName(platform, language, table[start:start+size])
		if value = strings.TrimSpace(value); value != "" && priority > priorities[id] {
			names[id], priorities[id] = value, priority
		}
	}
	return names
}

func decodeFontName(platform, language uint16, data []byte) (string, int) {
	switch platform {
	case 0, 3:
		if len(data)%2 != 0 {
			return "", 0
		}
		words := make([]uint16, len(data)/2)
		for i := range words {
			words[i] = big.Uint16(data[2*i:])
		}
		if language == 0x409 {
			return string(utf16.Decode(words)), 3
		}
		return string(utf16.Decode(words)), 2
	case 1:
		var decoded strings.Builder
		for _, character := range data {
			decoded.WriteRune(charmap.Macintosh.DecodeByte(character))
		}
		return decoded.String(), 1
	}
	return "", 0
}

type pdfFont struct {
	doc        *model.Context
	dict       types.Dict
	cid        types.Dict
	program    []byte
	family     string
	raw        string
	postScript string
	style      domain.FontStyle
	category   string
}

type fontWalk struct {
	doc   *model.Context
	ctx   context.Context
	nodes map[int]bool
	fonts map[int]bool
	found []pdfFont
}

func discoverFonts(ctx context.Context, data []byte, sweep bool) ([]pdfFont, error) {
	doc, err := api.ReadContext(ctx, bytes.NewReader(data), configuration())
	if err != nil {
		return nil, fmt.Errorf("read PDF fonts: %w", err)
	}
	if err := doc.EnsurePageCount(); err != nil {
		return nil, fmt.Errorf("count pages for font audit: %w", err)
	}
	walk := fontWalk{doc: doc, ctx: ctx, nodes: map[int]bool{}, fonts: map[int]bool{}}
	for i := 1; i <= doc.PageCount; i++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		_, _, attrs, err := doc.PageDict(ctx, i, false)
		if err != nil {
			return nil, fmt.Errorf("read page font resources: %w", err)
		}
		walk.resources(attrs.Resources, 0)
	}
	if sweep {
		walk.indirectFonts()
	}
	return walk.found, ctx.Err()
}

func (w *fontWalk) indirectFonts() {
	for _, number := range slices.Sorted(maps.Keys(w.doc.Table)) {
		if w.ctx.Err() != nil {
			break
		}
		entry := w.doc.Table[number]
		if entry.Free || entry.Generation == nil {
			continue
		}
		ref := *types.NewIndirectRef(number, *entry.Generation)
		object, err := w.doc.Dereference(ref)
		if err != nil {
			continue
		}
		dict, ok := object.(types.Dict)
		if ok && dictName(dict, "Type") == "Font" && !strings.HasPrefix(dictName(dict, "Subtype"), "CIDFont") {
			w.add(ref)
		}
	}
}

func visited(obj types.Object, seen map[int]bool) bool {
	if ref, ok := obj.(types.IndirectRef); ok {
		number := ref.ObjectNumber.Value()
		if seen[number] {
			return true
		}
		seen[number] = true
	}
	return false
}

func (w *fontWalk) resources(obj types.Object, depth int) {
	if depth > 64 || w.ctx.Err() != nil || visited(obj, w.nodes) {
		return
	}
	res := optionalDict(w.doc, obj)
	fonts := optionalDict(w.doc, res["Font"])
	for _, key := range slices.Sorted(maps.Keys(fonts)) {
		w.add(fonts[key])
	}
	forms := optionalDict(w.doc, res["XObject"])
	for _, key := range slices.Sorted(maps.Keys(forms)) {
		form := forms[key]
		if visited(form, w.nodes) {
			continue
		}
		stream, _, err := w.doc.DereferenceStreamDict(form)
		if err == nil && stream != nil && dictName(stream.Dict, "Subtype") == "Form" {
			w.resources(stream.Dict["Resources"], depth+1)
		}
	}
}

func (w *fontWalk) add(obj types.Object) {
	if visited(obj, w.fonts) {
		return
	}
	dict := optionalDict(w.doc, obj)
	if dict == nil {
		return
	}
	cid := dict
	if descendants, err := w.doc.DereferenceArray(dict["DescendantFonts"]); err == nil && len(descendants) > 0 {
		if descendant := optionalDict(w.doc, descendants[0]); descendant != nil {
			cid = descendant
		}
	}
	descriptor := optionalDict(w.doc, cid["FontDescriptor"])
	raw := dictName(dict, "BaseFont")
	if raw == "" {
		raw = dictName(dict, "Name")
	}
	if raw == "" {
		raw = "Type 3"
	}
	f := pdfFont{doc: w.doc, dict: dict, cid: cid, raw: raw, family: fontFamily(raw), style: faceStyle(raw)}
	f.inspectDescriptor(descriptor)
	w.found = append(w.found, f)
}

func (f *pdfFont) inspectDescriptor(descriptor types.Dict) {
	for _, key := range []string{"FontFile", "FontFile2", "FontFile3"} {
		if data := fontStream(f.doc, descriptor[key]); len(data) > 0 {
			f.program = data
			break
		}
	}
	tables := fontTables(f.program)
	names := fontNames(tables["name"])
	f.postScript = stripFontSubset(cmp.Or(names[6], dictName(descriptor, "FontName")))
	for _, candidate := range []string{names[16], names[1], fontFamily(names[4]), fontFamily(names[6])} {
		if candidate = stripFontSubset(candidate); candidate != "" {
			f.family = candidate
			break
		}
	}
	style := fontTableStyle(tables, names, string(f.style)+" "+dictName(descriptor, "FontName"))
	flags, weight := dictInt(descriptor, "Flags"), dictInt(descriptor, "FontWeight")
	f.style = styleOf(style.Bold() || weight >= 650 || flags&262144 != 0, style.Italic() || flags&64 != 0)
	f.category = "Sans"
	switch {
	case flags&1 != 0:
		f.category = "Mono"
	case flags&2 != 0:
		f.category = "Serif"
	case flags&8 != 0:
		f.category = "Script"
	}
}

func optionalDict(doc *model.Context, obj types.Object) types.Dict {
	dict, err := doc.DereferenceDict(obj)
	if err != nil {
		return nil
	}
	return dict
}

func fontStream(doc *model.Context, obj types.Object) []byte {
	if obj == nil {
		return nil
	}
	stream, _, err := doc.DereferenceStreamDict(obj)
	if err != nil || stream == nil || stream.Decode() != nil {
		return nil
	}
	return stream.Content
}

func dictName(dict types.Dict, key string) string {
	if name := dict.NameEntry(key); name != nil {
		return *name
	}
	return ""
}

func dictInt(dict types.Dict, key string) int {
	if number := dict.IntEntry(key); number != nil {
		return *number
	}
	return 0
}

var cmapSections = regexp.MustCompile(`(?s)begin(bfchar|bfrange)\b(.*?)end(?:bfchar|bfrange)`)
var cmapTokens = regexp.MustCompile(`<[[:xdigit:]]+>|\[|\]`)

func readToUnicode(data []byte) map[int]rune {
	result := map[int]rune{}
	for _, section := range cmapSections.FindAllStringSubmatch(string(data), -1) {
		tokens := cmapTokens.FindAllString(section[2], -1)
		for len(tokens) >= 2 {
			start := cmapNumber(tokens[0])
			if section[1] == "bfchar" {
				addMappedRune(result, start, cmapNumber(tokens[1]))
				tokens = tokens[2:]
				continue
			}
			if len(tokens) < 3 {
				break
			}
			end, target := min(cmapNumber(tokens[1]), start+4095), tokens[2]
			tokens = tokens[3:]
			if target == "[" {
				for len(tokens) > 0 && tokens[0] != "]" {
					if start <= end {
						addMappedRune(result, start, cmapNumber(tokens[0]))
						start++
					}
					tokens = tokens[1:]
				}
				if len(tokens) > 0 {
					tokens = tokens[1:]
				}
				continue
			}
			for code := start; code <= end; code++ {
				addMappedRune(result, code, cmapNumber(target)+code-start)
			}
		}
	}
	return result
}

func cmapNumber(token string) int {
	value, _ := strconv.ParseUint(strings.Trim(token, "<>"), 16, 32)
	return int(value)
}

func addMappedRune(result map[int]rune, code, value int) {
	if value > 0xffff {
		if decoded := utf16.DecodeRune(rune(value>>16), rune(value&0xffff)); decoded != '\ufffd' {
			result[code] = decoded
		}
	} else if value >= 32 && (value < 0xd800 || value > 0xdfff) {
		result[code] = rune(value)
	}
}
