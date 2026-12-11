package pdf

import (
	"bytes"
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"unicode"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/font"
	"golang.org/x/image/font/sfnt"
)

func fontKey(name string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, name)
}

func sameFontFamily(a, b string) bool {
	return fontKey(stripFontSubset(a)) == fontKey(stripFontSubset(b))
}

func matchesFont(name string, asset domain.StudioFont) bool {
	name = stripFontSubset(name)
	for _, alias := range append([]string{asset.Family, asset.Name}, asset.Aliases...) {
		alias = stripFontSubset(alias)
		if sameFontFamily(name, alias) || fontVariantKey(name) == fontVariantKey(alias) ||
			sameFontFamily(fontFamily(name), fontFamily(alias)) {
			return true
		}
	}
	return false
}

// FontPreviewAliases includes cleaned names used by newly extracted text and
// keeps saved aliases available to existing drafts.
func FontPreviewAliases(font domain.StudioFont) []string {
	aliases := slices.Clone(font.Aliases)
	for _, name := range append([]string{font.Family, font.Name}, font.Aliases...) {
		clean := stripFontSubset(name)
		if clean != name && clean != "" && !slices.Contains(aliases, clean) {
			aliases = append(aliases, clean)
		}
	}
	return aliases
}

// InspectFontFile validates the original font program and gives storage its metadata.
func InspectFontFile(data []byte, extension string, aliases []string) (domain.FontAsset, error) {
	extension = strings.ToLower(strings.TrimPrefix(extension, "."))
	if len(data) < 12 || len(data) > 24<<20 || extension != "ttf" && extension != "otf" {
		return domain.FontAsset{}, fmt.Errorf("select a valid .ttf or .otf font smaller than 24 MB")
	}
	parsed, err := sfnt.Parse(data)
	if err != nil {
		return domain.FontAsset{}, fmt.Errorf("read OpenType font: %w", err)
	}
	tables := fontTables(data)
	names := fontNames(tables["name"])
	family := names[16]
	if family == "" {
		family = names[1]
	}
	if family == "" || len(family) > 160 || parsed.NumGlyphs() < 2 {
		return domain.FontAsset{}, fmt.Errorf("font has no usable family name or outlines")
	}
	style := fontTableStyle(tables, names, "")
	name := names[6]
	if name == "" {
		name = fontPostScript(family, style)
	}
	return domain.FontAsset{StudioFont: domain.StudioFont{
		Family: family, Name: name, Style: style, Format: extension, Aliases: slices.Clone(aliases),
	}, Data: data}, nil
}

func fontTableStyle(tables map[string][]byte, names map[uint16]string, hint string) domain.FontStyle {
	style := faceStyle(hint + " " + names[2] + " " + names[6] + " " + names[17])
	if os2 := tables["OS/2"]; len(os2) >= 64 {
		bits := big.Uint16(os2[62:])
		return styleOf(style.Bold() || bits&0x20 != 0 || big.Uint16(os2[4:]) >= 650, style.Italic() || bits&1 != 0)
	}
	return style
}

func faceStyle(name string) domain.FontStyle {
	name = fontVariantKey(name)
	return styleOf(strings.Contains(name, "bold") || strings.Contains(name, "black"),
		strings.Contains(name, "italic") || strings.Contains(name, "oblique"))
}

func styleOf(bold, italic bool) domain.FontStyle {
	switch {
	case bold && italic:
		return domain.FontBoldItalic
	case bold:
		return domain.FontBold
	case italic:
		return domain.FontItalic
	default:
		return domain.FontRegular
	}
}

// InspectFonts resolves every discovered family and counts extracted text blocks by family.
func InspectFonts(ctx context.Context, data []byte, installed []domain.StudioFont, blocks map[string]int) ([]domain.FontAuditEntry, error) {
	faces, err := discoverFonts(ctx, data, false)
	if err != nil {
		return nil, err
	}
	return auditFontGroups(faces, installed, blocks, scanLocalFonts(ctx, localFontDirs())), ctx.Err()
}

func auditFontGroups(faces []pdfFont, installed []domain.StudioFont, blocks map[string]int, locals localFontIndex) []domain.FontAuditEntry {
	grouped := map[string]domain.FontAuditEntry{}
	for i, key := range fontGroupKeys(faces) {
		face := faces[i]
		group := grouped[key]
		if group.Family == "" {
			group.Family = face.family
		}
		group.Embedded = group.Embedded || len(face.program) > 0 || dictName(face.dict, "Subtype") == "Type3"
		addAuditName(&group, stripFontSubset(face.raw))
		addAuditName(&group, face.postScript)
		if matched := locals.match(face.raw, face.postScript); matched != nil {
			if group.LocalFonts == nil {
				group.LocalFonts = map[string]domain.LocalFontMatch{}
			}
			for _, name := range []string{face.raw, stripFontSubset(face.raw), face.postScript} {
				if name != "" {
					group.LocalFonts[name] = matched.LocalFontMatch
				}
			}
		}
		group.Category = classifyFamily(face.family, face.category)
		grouped[key] = group
	}
	result := make([]domain.FontAuditEntry, 0, len(grouped))
	for _, key := range slices.Sorted(maps.Keys(grouped)) {
		entry := grouped[key]
		countFontBlocks(&entry, blocks)
		entry.Status = fontStatus(entry, installed, locals)
		if entry.Status == "Web" {
			entry.Family = webFamily(entry.Family)
		}
		entry.Similar = similarFonts(entry.Family, entry.Category)
		result = append(result, entry)
	}
	return result
}

// A variant can appear in several subsets with different family metadata.
func fontGroupKeys(faces []pdfFont) []string {
	families := make([]string, len(faces))
	variants := map[string]string{}
	for i, face := range faces {
		name := face.postScript
		if name == "" {
			name = face.raw
		}
		variant := fontVariantKey(name)
		family, seen := variants[variant]
		if !seen {
			family = fontVariantKey(face.family)
			variants[variant] = family
		}
		families[i] = family
	}
	return families
}

func addAuditName(entry *domain.FontAuditEntry, name string) {
	if name != "" && !slices.Contains(entry.Names, name) {
		entry.Names = append(entry.Names, name)
	}
}

func countFontBlocks(entry *domain.FontAuditEntry, blocks map[string]int) {
	families := map[string]bool{fontVariantKey(entry.Family): true}
	for _, name := range entry.Names {
		families[fontVariantKey(fontFamily(name))] = true
	}
	for _, raw := range slices.Sorted(maps.Keys(blocks)) {
		name := stripFontSubset(raw)
		if families[fontVariantKey(fontFamily(name))] {
			entry.Blocks += blocks[raw]
			addAuditName(entry, name)
		}
	}
}

// AuditDocumentFonts reuses the loaded preview and text extractor without doing color sampling.
func (s *Service) AuditDocumentFonts(ctx context.Context, id string, installed []domain.StudioFont) ([]domain.FontAuditEntry, error) {
	src := s.sources.get(id)
	if src == nil {
		return nil, fmt.Errorf("the font audit document has changed")
	}
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(src.ctx, cancel)
	defer cancel()
	defer stop()
	counts := map[string]int{}
	if renderer, ok := s.renderer.(*PDFiumRenderer); ok {
		for i := range src.document.Pages {
			blocks, err := renderer.extractText(ctx, bytes.NewReader(src.data), i, "")
			if err != nil {
				return nil, fmt.Errorf("count font usage on page %d: %w", i+1, err)
			}
			for _, block := range blocks {
				counts[block.Style.Font]++
			}
		}
	}
	return InspectFonts(ctx, src.data, installed, counts)
}

func fontStatus(entry domain.FontAuditEntry, installed []domain.StudioFont, local localFontIndex) string {
	names := append([]string{entry.Family}, entry.Names...)
	for _, name := range names {
		if slices.ContainsFunc(installed, func(asset domain.StudioFont) bool { return matchesFont(name, asset) }) {
			return "Studio"
		}
	}
	for _, name := range names {
		if font.IsCoreFont(stripFontSubset(name)) {
			return "Standard 14"
		}
	}
	if webFamily(entry.Family) != "" {
		return "Web"
	}
	if local.match(entry.Names...) != nil {
		return "Local"
	}
	return "Missing"
}

func webFamily(family string) string {
	for _, name := range strings.Split(webFontFamilies, "|") {
		if sameFontFamily(name, family) {
			return name
		}
	}
	return ""
}

const webFontFamilies = "Roboto|Roboto Condensed|Roboto Slab|Open Sans|Lato|Montserrat|Poppins|Inter|Outfit|Raleway|Nunito|Nunito Sans|Oswald|Source Sans 3|Source Sans Pro|DM Sans|DM Serif Display|DM Serif Text|Playfair Display|Merriweather|Merriweather Sans|Lora|PT Sans|PT Serif|Ubuntu|Ubuntu Mono|Ubuntu Condensed|Noto Sans|Noto Serif|Noto Sans Mono|Noto Sans Display|Noto Serif Display|Work Sans|Fira Sans|Fira Code|Fira Mono|Inconsolata|IBM Plex Sans|IBM Plex Serif|IBM Plex Mono|IBM Plex Sans Condensed|Quicksand|Karla|Rubik|Cabin|Bitter|Arvo|Bebas Neue|Anton|Barlow|Barlow Condensed|Barlow Semi Condensed|Archivo|Archivo Black|Archivo Narrow|Asap|Asap Condensed|Crimson Text|Crimson Pro|Cormorant|Cormorant Garamond|EB Garamond|Libre Baskerville|Libre Caslon Text|Libre Franklin|Manrope|Mulish|Public Sans|Space Grotesk|Space Mono|Sora|Syne|Spectral|Vollkorn|Alegreya|Alegreya Sans|Josefin Sans|Josefin Slab|Cinzel|Alfa Slab One|Titillium Web|Exo 2|Dosis|Abel|Oxygen|Overpass|Red Hat Display|Red Hat Text|Red Hat Mono|Lexend|Jost|Wix Madefor Text|Plus Jakarta Sans|Urbanist|Afacad|Atkinson Hyperlegible|Assistant|Heebo|Kanit|Prompt|Sarabun|Tajawal|Cairo|Amiri|Satisfy|Pacifico|Dancing Script|Caveat|JetBrains Mono|Figtree|Geist|Geist Mono|Instrument Sans|Instrument Serif"

var fontCategories = [...]struct{ category, names string }{
	{"Mono", "Courier|Courier New|Consolas|Menlo|Monaco|Andale Mono|Lucida Console|DejaVu Sans Mono|Liberation Mono|Source Code Pro|Prestige Elite|Letter Gothic|OCR A|OCR B|SF Mono|Cascadia Code|Latin Modern Mono|Computer Modern Typewriter"},
	{"Serif", "Times|Times New Roman|Georgia|Garamond|Adobe Garamond Pro|Minion Pro|Palatino|Palatino Linotype|Book Antiqua|Baskerville|Baskerville Old Face|Cambria|Charter|Constantia|Bodoni|Bodoni 72|Didot|Caslon|Adobe Caslon Pro|Century|Century Schoolbook|Bookman|New York|Hoefler Text|Perpetua|Sabon|Bembo|Caslon Pro|Trajan Pro|Latin Modern Roman|Computer Modern Roman|Nimbus Roman|Liberation Serif|TeX Gyre Pagella|TeX Gyre Termes|Utopia|Warnock Pro|Arno Pro|Chaparral Pro|Rockwell|Clarendon"},
	{"Sans", "Helvetica|Helvetica Neue|Arial|Arial Narrow|Arial Black|Verdana|Tahoma|Calibri|Aptos|Aptos Display|Gill Sans|Gill Sans MT|Segoe UI|San Francisco|SF Pro|Avenir|Avenir Next|Futura|Gotham|Proxima Nova|Myriad Pro|Frutiger|Univers|Akzidenz Grotesk|DIN|DIN Next|Eurostile|Century Gothic|Trebuchet MS|Lucida Grande|Lucida Sans|Lucida Sans Unicode|Franklin Gothic|News Gothic|Geneva|Optima|Impact|DIN Alternate|DejaVu Sans|Nimbus Sans|Liberation Sans|TeX Gyre Heros|Latin Modern Sans|Computer Modern Sans Serif|Corbel|Candara|Tw Cen MT|Meta Pro|Acumin Pro|Neue Haas Grotesk"},
	{"Script", "Brush Script MT|Comic Sans MS|Segoe Script|Bradley Hand|Snell Roundhand|Chancery|Zapf Chancery|Apple Chancery|Lucida Handwriting|Monotype Corsiva|Edwardian Script ITC|Kunstler Script"},
}

func classifyFamily(family, fallback string) string {
	for _, category := range fontCategories {
		for _, name := range strings.Split(category.names, "|") {
			if sameFontFamily(family, name) {
				return category.category
			}
		}
	}
	return fallback
}

func similarFonts(family, category string) []string {
	switch fontKey(family) {
	case "calibri", "aptos", "segoeui", "myriadpro":
		return []string{"Carlito", "Source Sans 3", "Helvetica"}
	case "cambria", "constantia":
		return []string{"Caladea", "Lora", "Times-Roman"}
	case "avenir", "avenirnext", "gotham", "futura", "centurygothic":
		return []string{"Montserrat", "Poppins", "Helvetica"}
	}
	switch category {
	case "Serif":
		return []string{"Times-Roman", "Georgia", "Libre Baskerville"}
	case "Mono":
		return []string{"Courier", "Consolas", "IBM Plex Mono"}
	case "Script":
		return []string{"Dancing Script", "Georgia", "Times-Roman"}
	default:
		return []string{"Helvetica", "Arial", "Inter"}
	}
}

// InspectInstalledFamily reopens the existing outlines of the saved font faces.
func InspectInstalledFamily(ctx context.Context, family string, assets []domain.FontAsset) (domain.HybridFontFamily, error) {
	var variants []domain.StyleVariant
	for _, asset := range assets {
		if !sameFontFamily(asset.Family, family) {
			continue
		}
		parsed, err := sfnt.Parse(asset.Data)
		if err != nil {
			return domain.HybridFontFamily{}, fmt.Errorf("read saved %s font: %w", asset.Style, err)
		}
		glyphs := []glyph{}
		for _, character := range ForgeCharacters {
			if err := ctx.Err(); err != nil {
				return domain.HybridFontFamily{}, err
			}
			index, err := parsed.GlyphIndex(nil, character)
			if err != nil {
				return domain.HybridFontFamily{}, err
			}
			if index == 0 {
				continue
			}
			g, err := sfntGlyph(parsed, nil, character, index)
			if err != nil {
				return domain.HybridFontFamily{}, err
			}
			g.Source = "Studio"
			glyphs = append(glyphs, g)
		}
		variants = append(variants, domain.StyleVariant{Style: asset.Style, Stem: variantStem(glyphs), Glyphs: glyphs})
	}
	return domain.HybridFontFamily{Family: family, Styles: variants}, ctx.Err()
}
