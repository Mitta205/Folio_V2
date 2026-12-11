package pdf

import (
	"image/color"
	"testing"

	"Folio_V2/internal/domain"
)

func TestExportTextBoxFillAndBorderEC16(t *testing.T) {
	refs := []domain.PageRef{{ID: "page"}}
	text := domain.TextBlock{PageID: "page", Text: "Decorated", IsOriginal: true, IsModified: true,
		Style: domain.TextStyle{Font: "Helvetica", FontSize: 10, LineHeight: 1.15, Alignment: "left", Ink: "#000000"},
		Rect:  domain.RectPt{X: 80, Y: 40, W: 100, H: 40}, OriginalLineRects: []domain.RectPt{{X: 20, Y: 20, W: 40, H: 12}},
		Background: "#00FF00", BackgroundMode: domain.BgCustom, BackgroundCustom: "#FFFF00",
		BorderColor: "#0000FF", BorderWidth: 3}
	state := domain.DocumentState{Pages: refs, TextEdits: []domain.TextBlock{text}}
	renderer := exportRenderer(t)
	for _, mode := range []domain.BgMatchMode{domain.BgCustom, domain.BgNone} {
		state.TextEdits[0].BackgroundMode = mode
		data := exportForTest(t, state, refs, nil)
		pixels := renderExport(t, renderer, data, 0, 612, 792)
		fill := color.NRGBA{255, 255, 0, 255}
		if mode == domain.BgNone {
			fill = color.NRGBA{255, 255, 255, 255}
		}
		for _, point := range []struct {
			x, y int
			want color.NRGBA
		}{{25, 25, color.NRGBA{0, 255, 0, 255}}, {81, 60, color.NRGBA{0, 0, 255, 255}}, {140, 65, fill}} {
			if got := color.NRGBAModel.Convert(pixels.At(point.x, point.y)); got != point.want {
				t.Errorf("%s pixel (%d,%d) = %v, want %v", mode, point.x, point.y, got, point.want)
			}
		}
	}
}
