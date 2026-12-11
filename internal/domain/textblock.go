package domain

import "slices"

// RectPt uses the top-left origin of the displayed page.
type RectPt struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

type BgMatchMode string

const (
	BgAuto   BgMatchMode = "auto"
	BgNone   BgMatchMode = "none"
	BgCustom BgMatchMode = "custom"
)

type TextStyle struct {
	Font          string  `json:"font"`
	RawName       string  `json:"rawName,omitempty"`
	DisplayName   string  `json:"displayName,omitempty"`
	FontSize      float64 `json:"fontSize"`
	Bold          bool    `json:"bold"`
	Italic        bool    `json:"italic"`
	Underline     bool    `json:"underline"`
	Strike        bool    `json:"strike"`
	Alignment     string  `json:"alignment"`
	LineHeight    float64 `json:"lineHeight"`
	LetterSpacing float64 `json:"letterSpacing"`
	OpticalStroke float64 `json:"opticalStroke"`
	Ink           string  `json:"ink"`
}

type TextBlock struct {
	ID                string      `json:"id"`
	PageID            string      `json:"pageId"`
	Text              string      `json:"text"`
	Rect              RectPt      `json:"rect"`
	Angle             int         `json:"angle"`
	Style             TextStyle   `json:"style"`
	IsOriginal        bool        `json:"isOriginal"`
	IsModified        bool        `json:"isModified"`
	OriginalLineRects []RectPt    `json:"originalLineRects"`
	Background        string      `json:"background"`
	BackgroundMode    BgMatchMode `json:"backgroundMode"`
	BackgroundCustom  string      `json:"backgroundCustom"`
	BorderColor       string      `json:"borderColor,omitempty"`
	BorderWidth       float64     `json:"borderWidth,omitempty"`
}

func CloneTextBlocks(blocks []TextBlock) []TextBlock {
	clone := slices.Clone(blocks)
	for i := range clone {
		clone[i].OriginalLineRects = slices.Clone(clone[i].OriginalLineRects)
	}
	return clone
}
