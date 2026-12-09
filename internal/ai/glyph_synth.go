package ai

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"Folio_V2/internal/domain"
)

const glyphBatchTimeout = 8 * time.Minute

var errGlyphOutputLimit = errors.New("OpenRouter reached the output limit before generating the requested glyphs")

type glyphJob struct {
	id     string
	ctx    context.Context
	cancel context.CancelFunc
	busy   bool
}

func (s *Service) BeginGlyphJob(ctx context.Context) string {
	s.glyphMu.Lock()
	defer s.glyphMu.Unlock()
	if s.glyph != nil {
		s.glyph.cancel()
	}
	ctx, cancel := context.WithCancel(ctx)
	s.glyph = &glyphJob{id: rand.Text(), ctx: ctx, cancel: cancel}
	return s.glyph.id
}

func (s *Service) StopGlyphJob(id string) {
	s.glyphMu.Lock()
	defer s.glyphMu.Unlock()
	if s.glyph != nil && s.glyph.id == id {
		s.glyph.cancel()
		s.glyph = nil
	}
}

func (s *Service) Synthesize(ctxID string, request domain.GlyphSynthesisRequest, family domain.HybridFontFamily) ([]domain.RetrievedGlyph, error) {
	s.glyphMu.Lock()
	job := s.glyph
	if job == nil || job.id != ctxID || job.ctx.Err() != nil {
		s.glyphMu.Unlock()
		return nil, context.Canceled
	}
	if job.busy {
		s.glyphMu.Unlock()
		return nil, errors.New("a glyph batch is already running")
	}
	job.busy = true
	s.glyphMu.Unlock()
	defer func() {
		s.glyphMu.Lock()
		job.busy = false
		s.glyphMu.Unlock()
	}()
	return s.synthesize(job.ctx, request, family)
}

type glyphMetrics struct {
	Ascender  float64 `json:"ascender"`
	Descender float64 `json:"descender"`
	CapHeight float64 `json:"capHeight"`
	XHeight   float64 `json:"xHeight"`
	Stem      float64 `json:"stem"`
}

type glyphPrompt struct {
	Family     string                  `json:"family"`
	Style      domain.FontStyle        `json:"style"`
	Reference  domain.FontStyle        `json:"referenceStyle"`
	Characters []string                `json:"characters"`
	Metrics    glyphMetrics            `json:"metrics"`
	Examples   []domain.RetrievedGlyph `json:"examples"`
}

func (s *Service) synthesize(ctx context.Context, request domain.GlyphSynthesisRequest, family domain.HybridFontFamily) ([]domain.RetrievedGlyph, error) {
	if err := validateGlyphRequest(request); err != nil {
		return nil, err
	}
	reference := glyphReference(family, request.Style)
	metrics, examples := measureReference(reference)
	if len(examples) == 0 {
		return nil, errors.New("extract reference glyphs before synthesizing text")
	}
	ctx, cancel := context.WithTimeout(ctx, glyphBatchTimeout)
	defer cancel()
	prompt := glyphPrompt{request.Family, request.Style, reference.Style, request.Characters, metrics, examples}
	glyphs, err := s.requestGlyphs(ctx, request.Model, prompt)
	if !errors.Is(err, errGlyphOutputLimit) {
		return glyphs, err
	}
	return s.finishLimitedGlyphBatch(ctx, request.Model, prompt, glyphs)
}

func (s *Service) finishLimitedGlyphBatch(ctx context.Context, model string, prompt glyphPrompt, glyphs []domain.RetrievedGlyph) ([]domain.RetrievedGlyph, error) {
	missing := slices.DeleteFunc(slices.Clone(prompt.Characters), func(character string) bool {
		return slices.ContainsFunc(glyphs, func(glyph domain.RetrievedGlyph) bool { return glyph.Character == character })
	})
	if len(missing) > 0 && len(prompt.Characters) > 1 {
		for group := range slices.Chunk(missing, (len(missing)+1)/2) {
			prompt.Characters = group
			next, err := s.requestGlyphs(ctx, model, prompt)
			if err != nil && !errors.Is(err, errGlyphOutputLimit) {
				return nil, err
			}
			glyphs = append(glyphs, next...)
		}
	}
	if len(glyphs) == 0 {
		return nil, errGlyphOutputLimit
	}
	return glyphs, nil
}

func (s *Service) requestGlyphs(ctx context.Context, model string, prompt glyphPrompt) ([]domain.RetrievedGlyph, error) {
	input, err := json.Marshal(prompt)
	if err != nil {
		return nil, fmt.Errorf("encode glyph request: %w", err)
	}
	system := "Create matching font outlines for the requested characters using the supplied measurements and outlines as reference data. " +
		"Use 1000 units per em, baseline y=0 and positive y upward. Match the target style. " +
		"Return only a JSON object with a glyphs array of {character, advance, path}. " +
		"Each path uses absolute SVG M L H V Q C Z commands with decimal coordinates. Close each contour with Z and reverse the winding of holes. " +
		"Use compact paths with Bézier curves for round forms and include only requested characters."
	body := completionRequest{Model: model, Messages: []message{{"system", system}, {"user", string(input)}},
		MaxTokens: 12000, Stream: true}
	name := strings.ToLower(model)
	if name == "anthropic/claude-sonnet-5.5" || strings.HasPrefix(name, "deepseek/deepseek-v4") || strings.HasPrefix(name, "deepseek/deepseek-r1") {
		body.Reasoning = &completionReasoning{Effort: "low", Exclude: true}
	}
	answer, err := s.complete(ctx, body)
	if errors.Is(err, errGlyphOutputLimit) {
		return validatedGlyphs(partialGlyphOutlines(answer), prompt.Characters), err
	}
	if err != nil {
		return nil, err
	}
	return decodeGlyphs(answer, prompt.Characters)
}

func readGlyphStream(reader io.Reader) (string, error) {
	scanner := bufio.NewScanner(io.LimitReader(reader, 16<<20))
	scanner.Buffer(make([]byte, 4096), 1<<20)
	var event, answer strings.Builder
	for scanner.Scan() {
		line := scanner.Text()
		if data, ok := strings.CutPrefix(line, "data:"); ok {
			event.WriteString(strings.TrimPrefix(data, " "))
			event.WriteByte('\n')
		}
		if line != "" || event.Len() == 0 {
			continue
		}
		data := strings.TrimSpace(event.String())
		event.Reset()
		if data == "" {
			continue
		}
		if data == "[DONE]" {
			return answer.String(), nil
		}
		delta, err := glyphDelta(data)
		answer.WriteString(delta)
		if errors.Is(err, errGlyphOutputLimit) {
			return answer.String(), err
		}
		if err != nil {
			return "", err
		}
	}
	if err := scanner.Err(); err != nil {
		return "", responseReadError(err)
	}
	return "", responseReadError(io.ErrUnexpectedEOF)
}

func glyphDelta(data string) (string, error) {
	var chunk completionResult
	if err := json.Unmarshal([]byte(data), &chunk); err != nil {
		return "", errors.New("OpenRouter returned an invalid glyph stream")
	}
	providerError := errors.New("OpenRouter could not complete the glyph batch. Try another glyph model.")
	if chunk.Error != nil {
		return "", providerError
	}
	if len(chunk.Choices) == 0 {
		return "", nil
	}
	choice := chunk.Choices[0]
	if choice.Error != nil || choice.FinishReason == "error" {
		return "", providerError
	}
	if choice.FinishReason == "length" {
		return choice.Delta.Content, errGlyphOutputLimit
	}
	if choice.FinishReason == "content_filter" {
		return "", errors.New("OpenRouter filtered the glyph batch. Try another glyph model.")
	}
	return choice.Delta.Content, nil
}

func validateGlyphRequest(request domain.GlyphSynthesisRequest) error {
	if len(request.Characters) == 0 || len(request.Characters) > maxGlyphs {
		return errors.New("a glyph batch must contain 1–24 characters")
	}
	if strings.TrimSpace(request.Family) == "" || utf8.RuneCountInString(request.Family) > 160 {
		return errors.New("invalid glyph family")
	}
	switch request.Style {
	case domain.FontRegular, domain.FontBold, domain.FontItalic, domain.FontBoldItalic:
	default:
		return errors.New("invalid glyph style")
	}
	seen := make(map[string]bool)
	for _, character := range request.Characters {
		r, size := utf8.DecodeRuneInString(character)
		letter := ('A' <= r && r <= 'Z') || ('a' <= r && r <= 'z')
		if size != len(character) || !letter || seen[character] {
			return errors.New("each glyph must be a distinct letter from A–Z or a–z")
		}
		seen[character] = true
	}
	return nil
}

func glyphReference(family domain.HybridFontFamily, style domain.FontStyle) domain.StyleVariant {
	var best domain.StyleVariant
	bestRank := 0
	for _, variant := range family.Styles {
		if !slices.ContainsFunc(variant.Glyphs, func(g domain.RetrievedGlyph) bool { return g.Source != "AI" && g.Source != "Standard" }) {
			continue
		}
		rank := 1
		if variant.Style == domain.FontRegular {
			rank = 2
		}
		if variant.Style == style {
			rank = 3
		}
		if rank > bestRank || rank == bestRank && len(variant.Glyphs) > len(best.Glyphs) {
			best, bestRank = variant, rank
		}
	}
	return best
}

func measureReference(reference domain.StyleVariant) (glyphMetrics, []domain.RetrievedGlyph) {
	metrics := glyphMetrics{Stem: reference.Stem}
	if !finite(metrics.Stem) || metrics.Stem <= 0 {
		metrics.Stem = 80
		if reference.Style.Bold() {
			metrics.Stem = 115
		}
	}
	var caps, lower []float64
	var examples []domain.RetrievedGlyph
	for _, glyph := range reference.Glyphs[:min(len(reference.Glyphs), 256)] {
		if glyph.Source == "AI" || glyph.Source == "Standard" || len(glyph.Contours) == 0 || len(glyph.Contours) > 24 ||
			!finite(glyph.Advance) || glyph.Advance <= 0 || glyph.Advance > 3000 {
			continue
		}
		lo, hi, valid := verticalBounds(glyph)
		if !valid {
			continue
		}
		metrics.Ascender = max(metrics.Ascender, hi)
		metrics.Descender = min(metrics.Descender, lo)
		r, _ := utf8.DecodeRuneInString(glyph.Character)
		if strings.ContainsRune("HEFILNT", r) {
			caps = append(caps, hi)
		}
		if strings.ContainsRune("aemnorsuvwxz", r) {
			lower = append(lower, hi)
		}
		if len(examples) < 4 {
			examples = append(examples, compactExample(glyph))
		}
	}
	metrics.CapHeight = medianOr(caps, max(600, metrics.Ascender))
	metrics.XHeight = medianOr(lower, math.Round(metrics.CapHeight*0.72))
	return metrics, examples
}

func verticalBounds(glyph domain.RetrievedGlyph) (float64, float64, bool) {
	lo, hi := math.Inf(1), math.Inf(-1)
	points := 0
	for _, contour := range glyph.Contours {
		points += len(contour)
		if points > 2048 {
			return 0, 0, false
		}
		for _, point := range contour {
			if !finite(point.X) || !finite(point.Y) || math.Abs(point.X) > 3000 || math.Abs(point.Y) > 3000 {
				return 0, 0, false
			}
			lo, hi = min(lo, point.Y), max(hi, point.Y)
		}
	}
	return lo, hi, hi > lo
}

func compactExample(glyph domain.RetrievedGlyph) domain.RetrievedGlyph {
	contours := make([][]domain.GlyphPoint, len(glyph.Contours))
	for i, contour := range glyph.Contours {
		step := max(1, (len(contour)+47)/48)
		for j := 0; j < len(contour); j += step {
			contours[i] = append(contours[i], domain.GlyphPoint{X: math.Round(contour[j].X), Y: math.Round(contour[j].Y)})
		}
	}
	glyph.Contours = contours
	return glyph
}

func medianOr(values []float64, fallback float64) float64 {
	if len(values) == 0 {
		return fallback
	}
	slices.Sort(values)
	return values[len(values)/2]
}
