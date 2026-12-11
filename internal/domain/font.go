package domain

type FontStyle string

const (
	FontRegular    FontStyle = "Regular"
	FontBold       FontStyle = "Bold"
	FontItalic     FontStyle = "Italic"
	FontBoldItalic FontStyle = "Bold Italic"
)

func (s FontStyle) Bold() bool   { return s == FontBold || s == FontBoldItalic }
func (s FontStyle) Italic() bool { return s == FontItalic || s == FontBoldItalic }

type LocalFontMatch struct {
	Names []string  `json:"names"`
	Style FontStyle `json:"style"`
}

type FontAuditEntry struct {
	Family     string                    `json:"family"`
	Names      []string                  `json:"names"`
	Embedded   bool                      `json:"embedded"`
	Blocks     int                       `json:"blocks"`
	Category   string                    `json:"category"`
	Status     string                    `json:"status"`
	Similar    []string                  `json:"similar"`
	LocalFonts map[string]LocalFontMatch `json:"localFonts,omitempty"`
}

type StudioFont struct {
	ID      string    `json:"id"`
	Family  string    `json:"family"`
	Name    string    `json:"name"`
	Style   FontStyle `json:"style"`
	Format  string    `json:"format"`
	Hybrid  bool      `json:"hybrid"`
	Aliases []string  `json:"aliases"`
}

type FontAsset struct {
	StudioFont
	Data []byte `json:"-"`
}

type FontPreview struct {
	Font StudioFont `json:"font"`
	Data string     `json:"data"`
}

type GlyphPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type RetrievedGlyph struct {
	Character string         `json:"character"`
	Advance   float64        `json:"advance"`
	Contours  [][]GlyphPoint `json:"contours"`
	Source    string         `json:"source"`
}

type StyleVariant struct {
	Style  FontStyle        `json:"style"`
	Stem   float64          `json:"stem"`
	Glyphs []RetrievedGlyph `json:"glyphs"`
}

type HybridFontFamily struct {
	Family string         `json:"family"`
	Styles []StyleVariant `json:"styles"`
}
