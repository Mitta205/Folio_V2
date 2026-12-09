package pdf

import (
	"fmt"
	"math"
	"slices"

	"Folio_V2/internal/domain"
	"golang.org/x/image/font/gofont/goregular"
	"golang.org/x/image/font/sfnt"
)

type point = domain.GlyphPoint
type contour = []domain.GlyphPoint
type glyph = domain.RetrievedGlyph

func fontStyles() []domain.FontStyle {
	return []domain.FontStyle{domain.FontRegular, domain.FontBold, domain.FontItalic, domain.FontBoldItalic}
}

func glyphBounds(contours []contour) (lo, hi point) {
	lo, hi = point{X: math.Inf(1), Y: math.Inf(1)}, point{X: math.Inf(-1), Y: math.Inf(-1)}
	for _, path := range contours {
		for _, p := range path {
			lo.X, lo.Y = min(lo.X, p.X), min(lo.Y, p.Y)
			hi.X, hi.Y = max(hi.X, p.X), max(hi.Y, p.Y)
		}
	}
	return
}

func scanGlyph(paths []contour, y float64) []float64 {
	var crossings []float64
	for _, path := range paths {
		for i, b := range path {
			a := path[(i+len(path)-1)%len(path)]
			if (a.Y > y) != (b.Y > y) {
				crossings = append(crossings, a.X+(b.X-a.X)*(y-a.Y)/(b.Y-a.Y))
			}
		}
	}
	slices.Sort(crossings)
	return crossings
}

func percentile(values []float64, ratio float64) float64 {
	if len(values) == 0 {
		return 0
	}
	slices.Sort(values)
	return values[int(float64(len(values)-1)*ratio)]
}

func glyphStem(glyph glyph) float64 {
	lo, hi := glyphBounds(glyph.Contours)
	if lo.Y >= hi.Y {
		return 0
	}
	var spans []float64
	for _, ratio := range []float64{.24, .34, .66, .76} {
		x := scanGlyph(glyph.Contours, lo.Y+ratio*(hi.Y-lo.Y))
		for i := 1; i < len(x); i += 2 {
			if width := x[i] - x[i-1]; width > 1 {
				spans = append(spans, width)
			}
		}
	}
	return percentile(spans, .35)
}

func glyphSlant(g glyph) float64 {
	lo, hi := glyphBounds(g.Contours)
	if lo.Y >= hi.Y {
		return 0
	}
	var mass, moment [2]float64
	for i := range 24 {
		y := lo.Y + (float64(i)+.5)*(hi.Y-lo.Y)/24
		x := scanGlyph(g.Contours, y)
		for j := 1; j < len(x); j += 2 {
			width := x[j] - x[j-1]
			mass[i/12] += width
			moment[i/12] += (x[j] + x[j-1]) * width / 2
		}
	}
	if mass[0] == 0 || mass[1] == 0 {
		return 0
	}
	return (moment[1]/mass[1] - moment[0]/mass[0]) / ((hi.Y - lo.Y) / 2)
}

func variantStem(glyphs []glyph) float64 {
	var stems []float64
	for _, g := range glyphs {
		if stem := glyphStem(g); stem > 0 {
			stems = append(stems, stem)
		}
	}
	return percentile(stems, .5)
}

func signedPolygonArea(path contour) float64 {
	var area float64
	for i, b := range path {
		a := path[(i+len(path)-1)%len(path)]
		area += a.X*b.Y - b.X*a.Y
	}
	return area / 2
}

func pointInPolygon(p point, path contour) bool {
	inside := false
	for i, b := range path {
		a := path[(i+len(path)-1)%len(path)]
		if (a.Y > p.Y) != (b.Y > p.Y) && p.X < a.X+(b.X-a.X)*(p.Y-a.Y)/(b.Y-a.Y) {
			inside = !inside
		}
	}
	return inside
}

func contourDepth(paths []contour, index int) int {
	depth := 0
	for i, path := range paths {
		if i != index && pointInPolygon(paths[index][0], path) {
			depth++
		}
	}
	return depth
}

func trueTypeWinding(paths []contour) []contour {
	result := slices.Clone(paths)
	for i, path := range paths {
		clockwise := signedPolygonArea(path) < 0
		if clockwise != (contourDepth(paths, i)%2 == 0) {
			result[i] = slices.Clone(path)
			slices.Reverse(result[i])
		}
	}
	return result
}

func unitNormal(a, b point) point {
	x, y := b.X-a.X, b.Y-a.Y
	if length := math.Hypot(x, y); length > 0 {
		return point{X: y / length, Y: -x / length}
	}
	return point{}
}

func offsetContour(path contour, delta float64) contour {
	area := signedPolygonArea(path)
	lo, hi := glyphBounds([]contour{path})
	if len(path) < 3 || area == 0 {
		return slices.Clone(path)
	}
	if delta < 0 {
		delta = max(delta, -.34*min(hi.X-lo.X, hi.Y-lo.Y))
	}
	delta *= math.Copysign(1, area)
	shifted := make(contour, len(path))
	for i, current := range path {
		a := unitNormal(path[(i+len(path)-1)%len(path)], current)
		b := unitNormal(current, path[(i+1)%len(path)])
		factor := delta / max(.5, 1+a.X*b.X+a.Y*b.Y)
		shifted[i] = point{X: current.X + (a.X+b.X)*factor, Y: current.Y + (a.Y+b.Y)*factor}
	}
	if signedPolygonArea(shifted)*area <= 0 {
		return slices.Clone(path)
	}
	return shifted
}

func adjustGlyph(g glyph, weight, slant float64) glyph {
	paths := make([]contour, len(g.Contours))
	for i, path := range g.Contours {
		delta := weight
		if len(path) > 0 && contourDepth(g.Contours, i)%2 != 0 {
			delta = -delta
		}
		if delta == 0 {
			paths[i] = slices.Clone(path)
		} else {
			paths[i] = offsetContour(path, delta)
		}
		for j := range paths[i] {
			paths[i][j].X += slant * paths[i][j].Y
		}
	}
	g.Contours = paths
	return g
}

func styleVariant(f domain.HybridFontFamily, style domain.FontStyle) domain.StyleVariant {
	for _, variant := range f.Styles {
		if variant.Style == style {
			return variant
		}
	}
	return domain.StyleVariant{Style: style, Glyphs: []glyph{}}
}

func boldDelta(f domain.HybridFontFamily) float64 {
	regular := styleVariant(f, domain.FontRegular).Stem
	bold := styleVariant(f, domain.FontBold).Stem
	if bold > regular && regular > 0 {
		return min(34, max(14, bold-regular))
	}
	return min(30, max(18, .28*regular))
}

// FillStandardGlyphs adds local digits, symbols and accented letters without replacing recovered outlines.
func FillStandardGlyphs(f domain.HybridFontFamily) (domain.HybridFontFamily, error) {
	known := make(map[string]bool)
	for _, variant := range f.Styles {
		for _, g := range variant.Glyphs {
			known[g.Character] = true
		}
	}
	if len(known) == 0 {
		return f, nil
	}
	parsed, err := sfnt.Parse(goregular.TTF)
	if err != nil {
		return f, fmt.Errorf("parse standard glyph font: %w", err)
	}
	var buffer sfnt.Buffer
	regular := styleVariant(f, domain.FontRegular)
	regular.Glyphs = slices.Clone(regular.Glyphs)
	for _, r := range forgeStandardCharacters {
		if known[string(r)] {
			continue
		}
		index, err := parsed.GlyphIndex(&buffer, r)
		if err != nil {
			return f, fmt.Errorf("look up standard glyph %q: %w", r, err)
		}
		if index == 0 {
			return f, fmt.Errorf("standard glyph %q is unavailable", r)
		}
		g, err := sfntGlyph(parsed, &buffer, r, index)
		if err != nil {
			return f, fmt.Errorf("read standard glyph %q: %w", r, err)
		}
		g.Source = "Standard"
		regular.Glyphs = append(regular.Glyphs, g)
	}
	f.Styles = slices.Clone(f.Styles)
	if i := slices.IndexFunc(f.Styles, func(v domain.StyleVariant) bool { return v.Style == domain.FontRegular }); i >= 0 {
		f.Styles[i] = regular
	} else {
		f.Styles = append(f.Styles, regular)
	}
	return f, nil
}

// DeriveRegular preserves existing Regular outlines and fills in missing characters.
func DeriveRegular(f domain.HybridFontFamily) (domain.HybridFontFamily, error) {
	regular := buildVariant(f, domain.FontRegular, 0)
	if len(regular.Glyphs) == 0 {
		return f, fmt.Errorf("extract vector glyphs before deriving Regular")
	}
	f.Styles = slices.Clone(f.Styles)
	if i := slices.IndexFunc(f.Styles, func(v domain.StyleVariant) bool { return v.Style == domain.FontRegular }); i >= 0 {
		f.Styles[i] = regular
	} else {
		f.Styles = append([]domain.StyleVariant{regular}, f.Styles...)
	}
	return f, nil
}

func buildVariant(f domain.HybridFontFamily, style domain.FontStyle, thickness float64) domain.StyleVariant {
	seen := map[string]bool{}
	weight := boldDelta(f)
	result := domain.StyleVariant{Style: style, Glyphs: []glyph{}}
	order := []domain.FontStyle{style, domain.FontRegular, domain.FontBold, domain.FontItalic, domain.FontBoldItalic}
	for _, from := range order {
		for _, g := range styleVariant(f, from).Glyphs {
			if seen[g.Character] {
				continue
			}
			seen[g.Character] = true
			delta, slope := thickness, 0.0
			if from.Bold() != style.Bold() {
				delta += weight
				if from.Bold() {
					delta -= 2 * weight
				}
			}
			if from.Italic() != style.Italic() {
				slope = .20
				if from.Italic() {
					slope = -.20
				}
			}
			if from != style {
				g.Source = "Derived"
			}
			result.Glyphs = append(result.Glyphs, adjustGlyph(g, delta, slope))
		}
	}
	slices.SortFunc(result.Glyphs, func(a, b glyph) int {
		if a.Character < b.Character {
			return -1
		}
		if a.Character > b.Character {
			return 1
		}
		return 0
	})
	result.Stem = variantStem(result.Glyphs)
	return result
}

func finishContour(paths []contour, path contour) []contour {
	if len(path) > 1 && path[0] == path[len(path)-1] {
		path = path[:len(path)-1]
	}
	if len(path) >= 3 && signedPolygonArea(path) != 0 {
		return append(paths, path)
	}
	return paths
}

func flattenCurve(path contour, controls []point) contour {
	if len(path) == 0 {
		return path
	}
	points := append([]point{path[len(path)-1]}, controls...)
	var length float64
	for i := 1; i < len(points); i++ {
		length += math.Hypot(points[i].X-points[i-1].X, points[i].Y-points[i-1].Y)
	}
	steps := min(40, max(4, int(math.Ceil(length/25))))
	for i := 1; i <= steps; i++ {
		t := float64(i) / float64(steps)
		var work [4]point
		copy(work[:], points)
		for n := len(points) - 1; n > 0; n-- {
			for j := range n {
				work[j] = point{X: (1-t)*work[j].X + t*work[j+1].X, Y: (1-t)*work[j].Y + t*work[j+1].Y}
			}
		}
		if work[0] != path[len(path)-1] {
			path = append(path, work[0])
		}
	}
	return path
}
