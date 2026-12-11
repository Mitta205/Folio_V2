package pdf

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// Six letters are standard. Some PDFs use a five-letter subset tag.
var fontSubset = regexp.MustCompile(`^[A-Z]{5,6}\+`)
var fontEncoding = regexp.MustCompile(`(?i)[-_, ]?(identity[-_ ]?[hv]|winansi(?:encoding)?|macroman(?:encoding)?|unicode)$`)

func stripFontSubset(name string) string {
	return fontSubset.ReplaceAllString(strings.TrimSpace(name), "")
}

type fontNameParts struct {
	family []string
	styles []string
}

func fontDisplayName(name string) string {
	parts := parseFontName(name)
	return strings.Join(append(parts.family, parts.styles...), " ")
}

func fontVariantKey(name string) string {
	return parseFontName(name).canonicalKey()
}

func (parts fontNameParts) canonicalKey() string {
	return strings.ToLower(strings.Join(parts.family, "") + strings.Join(parts.styles, ""))
}

func (parts fontNameParts) tokenKey() string {
	family := strings.ToLower(strings.Join(parts.family, ""))
	if family == "" {
		return ""
	}
	styles := slices.DeleteFunc(slices.Clone(parts.styles), func(style string) bool { return style == "Regular" })
	slices.Sort(styles)
	return family + "|" + strings.Join(slices.Compact(styles), "|")
}

func parseFontName(name string) fontNameParts {
	name = stripFontSubset(name)
	words := splitFontWords(fontEncoding.ReplaceAllString(name, ""))
	var styles []string
	for len(words) > 1 {
		limit := len(words) - 1
		if isFontFoundry(words[limit]) {
			words = words[:limit]
			continue
		}
		if strings.EqualFold(strings.Join(words, " "), "Times New Roman") {
			break
		}
		last := words[limit]
		if limit > 1 {
			if style := compoundFontStyle(words[limit-1] + last); style != "" {
				styles = append(styles, style)
				words = words[:limit-1]
				continue
			}
		}
		if style := canonicalFontStyle(last); style != "" {
			styles = append(styles, style)
			words = words[:limit]
			continue
		}
		break
	}
	slices.Reverse(styles)
	return fontNameParts{family: words, styles: styles}
}

func splitFontWords(name string) []string {
	var words []string
	for _, field := range strings.FieldsFunc(name, func(r rune) bool {
		return unicode.IsSpace(r) || r == '-' || r == '_' || r == ','
	}) {
		letters := []rune(field)
		start := 0
		for i := 1; i < len(letters); i++ {
			nextLower := i+1 < len(letters) && unicode.IsLower(letters[i+1])
			if unicode.IsUpper(letters[i]) &&
				(unicode.IsLower(letters[i-1]) || unicode.IsDigit(letters[i-1]) || nextLower) {
				words = append(words, string(letters[start:i]))
				start = i
			}
		}
		words = append(words, string(letters[start:]))
	}
	return words
}

func isFontFoundry(word string) bool {
	switch strings.ToLower(word) {
	case "mt", "ps", "psmt", "std", "pro", "flt":
		return true
	}
	return false
}

func compoundFontStyle(word string) string {
	switch strings.ToLower(word) {
	case "semibd", "smbd", "semibold":
		return "SemiBold"
	case "demibold":
		return "DemiBold"
	case "extrabold":
		return "ExtraBold"
	case "ultrabold":
		return "UltraBold"
	case "extralight":
		return "ExtraLight"
	case "ultralight":
		return "UltraLight"
	case "extracondensed":
		return "ExtraCondensed"
	case "ultracondensed":
		return "UltraCondensed"
	case "semicondensed":
		return "SemiCondensed"
	case "extraexpanded", "extraextended":
		return "ExtraExtended"
	case "ultraexpanded", "ultraextended":
		return "UltraExtended"
	case "semiexpanded", "semiextended":
		return "SemiExtended"
	}
	return ""
}

func canonicalFontStyle(word string) string {
	switch strings.ToLower(word) {
	case "cond", "cn", "condensed":
		return "Condensed"
	case "blk", "black":
		return "Black"
	case "lt", "light":
		return "Light"
	case "reg", "regular", "roman":
		return "Regular"
	case "med", "medium":
		return "Medium"
	case "bd", "bold":
		return "Bold"
	case "it", "ital", "italic", "obl", "oblique":
		return "Italic"
	case "ext", "exp", "expanded", "extended":
		return "Extended"
	case "thin":
		return "Thin"
	case "heavy":
		return "Heavy"
	case "narrow":
		return "Narrow"
	case "wide":
		return "Wide"
	default:
		return compoundFontStyle(word)
	}
}
