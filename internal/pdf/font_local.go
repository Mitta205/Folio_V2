package pdf

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/font"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/math/fixed"
)

func localFontDirs() []string {
	home, err := os.UserHomeDir()
	if err != nil {
		home = ""
	}
	switch runtime.GOOS {
	case "windows":
		system, user := os.Getenv("WINDIR"), os.Getenv("LOCALAPPDATA")
		if system == "" {
			system = `C:\Windows`
		}
		dirs := []string{filepath.Join(system, "Fonts")}
		if user != "" {
			dirs = append(dirs, filepath.Join(user, "Microsoft", "Windows", "Fonts"))
		}
		return dirs
	case "darwin":
		dirs := []string{"/System/Library/Fonts", "/Library/Fonts", "/Network/Library/Fonts"}
		if home != "" {
			dirs = append(dirs, filepath.Join(home, "Library", "Fonts"))
		}
		return dirs
	default:
		return unixFontDirs(home)
	}
}

func unixFontDirs(home string) []string {
	dirs := []string{"/usr/share/fonts", "/usr/local/share/fonts"}
	if home != "" {
		dirs = append(dirs, filepath.Join(home, ".local", "share", "fonts"), filepath.Join(home, ".fonts"))
	}
	dataDirs := append(filepath.SplitList(os.Getenv("XDG_DATA_DIRS")), os.Getenv("XDG_DATA_HOME"))
	for _, root := range dataDirs {
		if filepath.IsAbs(root) {
			dir := filepath.Join(root, "fonts")
			if !slices.Contains(dirs, dir) {
				dirs = append(dirs, dir)
			}
		}
	}
	return dirs
}

const (
	localExactPostScript = iota
	localPostScript
	localFullName
	localFamilyStyle
	localStyleTokens
	localNamePriorities
)

type localFontFace struct {
	domain.LocalFontMatch
	path   string
	offset uint32
}

type localFontIndex [localNamePriorities]map[string]*localFontFace

func (index localFontIndex) match(names ...string) *localFontFace {
	canonical := make([]string, len(names))
	tokens := make([]string, len(names))
	for i, name := range names {
		if match := index[localExactPostScript][strings.ToLower(stripFontSubset(name))]; match != nil {
			return match
		}
		parts := parseFontName(name)
		canonical[i], tokens[i] = parts.canonicalKey(), parts.tokenKey()
	}
	for _, keys := range index[localPostScript:localStyleTokens] {
		if match := firstLocalFont(keys, canonical); match != nil {
			return match
		}
	}
	return firstLocalFont(index[localStyleTokens], tokens)
}

func firstLocalFont(index map[string]*localFontFace, names []string) *localFontFace {
	for _, name := range names {
		if match := index[name]; match != nil {
			return match
		}
	}
	return nil
}

func scanLocalFonts(ctx context.Context, dirs []string) localFontIndex {
	result := localFontIndex{{}, {}, {}, {}, {}}
	for _, dir := range dirs {
		err := filepath.WalkDir(dir, func(path string, entry os.DirEntry, err error) error {
			if err := ctx.Err(); err != nil {
				return err
			}
			if err != nil || entry.IsDir() {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(path))
			if ext == ".ttf" || ext == ".otf" || ext == ".ttc" {
				readLocalFontNames(ctx, path, result)
			}
			return nil
		})
		if err != nil {
			break
		}
	}
	return result
}

func readLocalFontNames(ctx context.Context, path string, names localFontIndex) {
	data, err := os.ReadFile(path)
	if err != nil || len(data) < 12 {
		return
	}
	switch string(data[:4]) {
	case "ttcf":
		count := min(uint64(big.Uint32(data[8:12])), uint64((len(data)-12)/4))
		for i := range count {
			if ctx.Err() != nil {
				return
			}
			offset := big.Uint32(data[12+4*i:])
			names.addFace(fontTablesAt(data, offset), path, offset)
		}
	case "\x00\x01\x00\x00", "true", "OTTO":
		names.addFace(fontTables(data), path, 0)
	}
}

func (index localFontIndex) addFace(tables map[string][]byte, path string, offset uint32) {
	records := fontNames(tables["name"])
	var names []string
	for _, id := range []uint16{6, 4} {
		if name := records[id]; name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return
	}
	face := &localFontFace{
		LocalFontMatch: domain.LocalFontMatch{Names: names, Style: fontTableStyle(tables, records, "")},
		path:           path, offset: offset,
	}
	if name := records[6]; name != "" {
		addLocalFont(index[localExactPostScript], strings.ToLower(name), face)
	}
	index.addName(localPostScript, records[6], face)
	index.addName(localFullName, records[4], face)
	for _, pair := range [][2]uint16{{1, 2}, {16, 17}} {
		if family, style := records[pair[0]], records[pair[1]]; family != "" && style != "" {
			index.addName(localFamilyStyle, family+" "+style, face)
		}
	}
}

func (index localFontIndex) addName(priority int, name string, face *localFontFace) {
	parts := parseFontName(name)
	if key := parts.canonicalKey(); key != "" {
		addLocalFont(index[priority], key, face)
		addLocalFont(index[localStyleTokens], parts.tokenKey(), face)
	}
}

func addLocalFont(index map[string]*localFontFace, key string, face *localFontFace) {
	if index[key] == nil {
		index[key] = face
	}
}

func shouldResolveLocal(name string) bool {
	name = stripFontSubset(name)
	return name != "" && !font.IsCoreFont(name) && webFamily(name) == ""
}

func (face *localFontFace) export(ctx context.Context, doc *model.Context, text string) (*embeddedFace, error) {
	data, err := os.ReadFile(face.path)
	if err != nil {
		return nil, err
	}
	if uint64(face.offset)+12 > uint64(len(data)) {
		return nil, fmt.Errorf("invalid local font data")
	}
	tables := fontTablesAt(data, face.offset)
	signature := string(data[face.offset:][:4])
	extension := "ttf"
	if signature == "OTTO" {
		extension = "otf"
	}
	if face.offset != 0 {
		data = assembleSFNT(signature, tables)
	}
	if localFontNeedsOutlines(tables["OS/2"], extension) {
		return localFontOutlines(ctx, data, text)
	}
	asset, err := InspectFontFile(data, extension, nil)
	if err != nil {
		return nil, err
	}
	return embedStudioFont(ctx, doc, asset, text)
}

func localFontNeedsOutlines(os2 []byte, extension string) bool {
	if len(os2) < 10 {
		return false
	}
	flags := big.Uint16(os2[8:])
	return flags&0x000e == 0x0002 || flags&0x0200 != 0 || (flags&0x0100 != 0 && extension == "otf")
}

func localFontOutlines(ctx context.Context, data []byte, text string) (*embeddedFace, error) {
	parsed, err := sfnt.Parse(data)
	if err != nil {
		return nil, err
	}
	chars, err := embeddingChars(ctx, parsed, text)
	if err != nil {
		return nil, err
	}
	outlines := make(map[rune]sfnt.Segments, len(chars))
	var buffer sfnt.Buffer
	for r, char := range chars {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		path, err := parsed.LoadGlyph(&buffer, sfnt.GlyphIndex(char.gid), fixed.I(1000), nil)
		if err != nil {
			return nil, fmt.Errorf("read outline for %q: %w", r, err)
		}
		outlines[r] = slices.Clone(path)
	}
	return &embeddedFace{chars: chars, outlines: outlines}, nil
}

func (p *exportCanvas) drawLocalOutlines(face *embeddedFace, style domain.TextStyle, value string, x, baseline, spacing float64) {
	paint := "f"
	if style.OpticalStroke > 0 {
		paint = "B"
	}
	for _, r := range value {
		path := face.outlines[r]
		if len(path) > 0 {
			p.write("q\n%.6f 0 0 %.6f %.6f %.6f cm\n", style.FontSize/1000, style.FontSize/1000, x, baseline)
			if style.OpticalStroke > 0 {
				p.write("%.6f w 1 j\n", style.OpticalStroke*1000/style.FontSize)
			}
			p.drawLocalGlyph(path)
			p.write("%s\nQ\n", paint)
		}
		x += face.chars[r].width*style.FontSize/1000 + style.LetterSpacing
		if r == ' ' {
			x += spacing
		}
	}
}

func (p *exportCanvas) drawLocalGlyph(path sfnt.Segments) {
	var x, y float64
	for _, segment := range path {
		a, b, c := segment.Args[0], segment.Args[1], segment.Args[2]
		ax, ay := float64(a.X)/64, float64(a.Y)/64
		bx, by := float64(b.X)/64, float64(b.Y)/64
		switch segment.Op {
		case sfnt.SegmentOpMoveTo:
			p.write("%.6f %.6f m\n", ax, ay)
		case sfnt.SegmentOpLineTo:
			p.write("%.6f %.6f l\n", ax, ay)
		case sfnt.SegmentOpQuadTo:
			p.write("%.6f %.6f %.6f %.6f %.6f %.6f c\n",
				(x+2*ax)/3, (y+2*ay)/3, (bx+2*ax)/3, (by+2*ay)/3, bx, by)
			ax, ay = bx, by
		case sfnt.SegmentOpCubeTo:
			cx, cy := float64(c.X)/64, float64(c.Y)/64
			p.write("%.6f %.6f %.6f %.6f %.6f %.6f c\n", ax, ay, bx, by, cx, cy)
			ax, ay = cx, cy
		}
		x, y = ax, ay
	}
}
