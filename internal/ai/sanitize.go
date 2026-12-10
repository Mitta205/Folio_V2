package ai

import (
	"encoding/json"
	"errors"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"Folio_V2/internal/domain"
)

const (
	maxBlocks = 160
	maxBlock  = 2500
	maxPrompt = 4000
	maxGlyphs = 24
)

var modelID = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}(:[a-zA-Z0-9][a-zA-Z0-9._-]{0,31})?$`)

func validModel(model string) bool { return modelID.MatchString(model) }

func catalogModel(model string) bool {
	if !validModel(model) {
		return false
	}
	switch strings.ToLower(model[strings.LastIndex(model, ":")+1:]) {
	case "batch", "tee", "nitro", "floor", "extended":
		return false
	}
	return true
}

func asciiHeader(value string) string {
	return strings.Map(func(r rune) rune {
		if r < 32 || r > 126 {
			return -1
		}
		return r
	}, value)
}

func takeCharacters(value string, limit int) (prefix, rest string) {
	for index := range value {
		if limit == 0 {
			return value[:index], value[index:]
		}
		limit--
	}
	return value, ""
}

func cleanAssistant(request domain.AssistantRequest, blocks []domain.AssistantBlock) ([]domain.AssistantBlock, error) {
	if request.Mode != "auto" && request.Mode != "edit" && request.Mode != "ask" {
		return nil, errors.New("invalid Assistant response mode")
	}
	if strings.TrimSpace(request.Prompt) == "" || utf8.RuneCountInString(request.Prompt) > maxPrompt {
		return nil, errors.New("enter an Assistant prompt of 1–4000 characters")
	}
	clean := make([]domain.AssistantBlock, 0, min(len(blocks), maxBlocks))
	seen := make(map[string]bool)
	for _, block := range blocks {
		if block.ID != "" && len(block.ID) <= 256 && block.Page > 0 && !seen[block.ID] && strings.TrimSpace(block.Text) != "" {
			block.Text, _ = takeCharacters(block.Text, maxBlock)
			clean = append(clean, block)
			seen[block.ID] = true
		}
		if len(clean) == maxBlocks {
			break
		}
	}
	if len(clean) == 0 {
		return nil, errors.New("there is no text in the selected scope")
	}
	return clean, nil
}

func jsonAnswer(answer string) string {
	// Some models add fenced code blocks even when asked for a JSON object.
	prefix, rest, fenced := strings.Cut(answer, "\n")
	if fenced && (prefix == "```json" || prefix == "```") && strings.HasSuffix(rest, "```") {
		return strings.TrimSpace(strings.TrimSuffix(rest, "```"))
	}
	return answer
}

func finite(value float64) bool { return !math.IsNaN(value) && !math.IsInf(value, 0) }

var svgTokens = regexp.MustCompile(`[MLHVQCZ]|[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)|[^ ,\t\r\n]`)

type outline struct {
	contours [][]domain.GlyphPoint
	current  []domain.GlyphPoint
	at       domain.GlyphPoint
	command  string
}

func parseOutline(path string) ([][]domain.GlyphPoint, bool) {
	if len(path) > 16000 {
		return nil, false
	}
	path = strings.Map(func(r rune) rune {
		if strings.ContainsRune("MLHVQCZ0123456789.,+- \t\r\n", r) {
			return r
		}
		return ' '
	}, path)
	tokens := svgTokens.FindAllString(path, 2401)
	if len(tokens) == 0 || len(tokens) > 2400 || tokens[0] != "M" {
		return nil, false
	}
	var result outline
	for len(tokens) != 0 {
		if strings.Contains("MLHVQCZ", tokens[0]) {
			result.command, tokens = tokens[0], tokens[1:]
		}
		consumed, ok := result.read(tokens)
		if !ok {
			return nil, false
		}
		tokens = tokens[consumed:]
	}
	return result.contours, len(result.current) == 0 && len(result.contours) > 0
}

func (shape *outline) read(tokens []string) (int, bool) {
	if shape.command == "Z" {
		if !hasArea(shape.current) {
			return 0, false
		}
		shape.contours = append(shape.contours, shape.current)
		shape.current, shape.command = nil, ""
		return 0, true
	}
	count := 2
	switch shape.command {
	case "H", "V":
		count = 1
	case "Q":
		count = 4
	case "C":
		count = 6
	case "":
		return 0, false
	}
	if len(tokens) < count || (shape.command == "M") != (len(shape.current) == 0) {
		return 0, false
	}
	var coords [6]float64
	for index, token := range tokens[:count] {
		value, err := strconv.ParseFloat(token, 64)
		if err != nil || math.Abs(value) > 3000 {
			return 0, false
		}
		coords[index] = value
	}
	shape.segment(coords)
	return count, len(shape.current) <= 2048
}

func (shape *outline) segment(c [6]float64) {
	p := domain.GlyphPoint{X: c[0], Y: c[1]}
	switch shape.command {
	case "M":
		shape.command = "L"
	case "H":
		p.Y = shape.at.Y
	case "V":
		p.X, p.Y = shape.at.X, p.X
	case "Q":
		end := domain.GlyphPoint{X: c[2], Y: c[3]}
		shape.curve(interpolate(shape.at, p, 2.0/3), interpolate(end, p, 2.0/3), end)
		return
	case "C":
		shape.curve(p, domain.GlyphPoint{X: c[2], Y: c[3]}, domain.GlyphPoint{X: c[4], Y: c[5]})
		return
	}
	shape.current = append(shape.current, p)
	shape.at = p
}

func interpolate(a, b domain.GlyphPoint, t float64) domain.GlyphPoint {
	return domain.GlyphPoint{X: a.X + (b.X-a.X)*t, Y: a.Y + (b.Y-a.Y)*t}
}

func (shape *outline) curve(control1, control2, end domain.GlyphPoint) {
	for step := 1; step <= 12; step++ {
		t := float64(step) / 12
		a, b, c := interpolate(shape.at, control1, t), interpolate(control1, control2, t), interpolate(control2, end, t)
		shape.current = append(shape.current, interpolate(interpolate(a, b, t), interpolate(b, c, t), t))
	}
	shape.at = end
}

func hasArea(points []domain.GlyphPoint) bool {
	if len(points) < 3 {
		return false
	}
	var area float64
	for i, point := range points {
		next := points[(i+1)%len(points)]
		area += point.X*next.Y - next.X*point.Y
	}
	return math.Abs(area) >= 1
}

type glyphOutline struct {
	Character string  `json:"character"`
	Advance   float64 `json:"advance"`
	Path      string  `json:"path"`
}

func decodeGlyphs(answer string, characters []string) ([]domain.RetrievedGlyph, error) {
	var response struct {
		Glyphs []glyphOutline `json:"glyphs"`
	}
	if json.Unmarshal([]byte(jsonAnswer(answer)), &response) != nil || response.Glyphs == nil {
		return nil, errors.New("OpenRouter did not return valid glyph JSON. Try a different model.")
	}
	return validatedGlyphs(response.Glyphs, characters), nil
}

func partialGlyphOutlines(answer string) []glyphOutline {
	if first, rest, ok := strings.Cut(answer, "\n"); ok && (first == "```json" || first == "```") {
		answer = rest
	}
	decoder := json.NewDecoder(strings.NewReader(answer))
	for _, expected := range []json.Token{json.Delim('{'), "glyphs", json.Delim('[')} {
		if token, err := decoder.Token(); err != nil || token != expected {
			return nil
		}
	}
	// Decode whole objects individually so a cut-off path cannot enter the Forge.
	var outlines []glyphOutline
	for decoder.More() {
		var outline glyphOutline
		if err := decoder.Decode(&outline); err != nil {
			break
		}
		outlines = append(outlines, outline)
	}
	return outlines
}

func validatedGlyphs(outlines []glyphOutline, characters []string) []domain.RetrievedGlyph {
	seen := make(map[string]bool)
	glyphs := make([]domain.RetrievedGlyph, 0, len(characters))
	for _, glyph := range outlines {
		if !slices.Contains(characters, glyph.Character) || seen[glyph.Character] ||
			!finite(glyph.Advance) || glyph.Advance < 40 || glyph.Advance > 3000 {
			continue
		}
		contours, ok := parseOutline(glyph.Path)
		if ok {
			glyphs = append(glyphs, domain.RetrievedGlyph{Character: glyph.Character, Advance: glyph.Advance, Contours: contours, Source: "AI"})
			seen[glyph.Character] = true
		}
	}
	return glyphs
}
