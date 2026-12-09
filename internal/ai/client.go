package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/storage"
)

const (
	defaultModel     = "openrouter/auto"
	cacheTTL         = 30 * time.Minute
	requestTimeout   = 2 * time.Minute
	chatEndpoint     = "/api/v1/chat/completions"
	jsonContentType  = "application/json"
	glyphContentType = "text/event-stream"
)

type Service struct {
	directory string
	baseURL   string
	client    *http.Client
	now       func() time.Time

	mu       sync.Mutex
	oauth    *authorization
	oauthErr string
	model    string

	catalogMu sync.Mutex
	catalog   []domain.AIModel
	expires   time.Time

	glyphMu sync.Mutex
	glyph   *glyphJob
}

func NewService(directory string) *Service {
	return &Service{
		directory: directory, baseURL: "https://openrouter.ai", now: time.Now,
		client: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		}},
	}
}

func (s *Service) path(name string) (string, error) {
	dir := s.directory
	if dir == "" {
		config, err := os.UserConfigDir()
		if err != nil {
			return "", fmt.Errorf("locate OpenRouter storage: %w", err)
		}
		dir = filepath.Join(config, "Folio V2", "openrouter")
	}
	return filepath.Join(dir, name), nil
}

func (s *Service) defaultModel() (string, error) {
	if s.model != "" {
		return s.model, nil
	}
	path, err := s.path("model")
	if err != nil {
		return "", err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return defaultModel, nil
	}
	if err != nil {
		return "", fmt.Errorf("read OpenRouter model preference: %w", err)
	}
	if !validModel(string(data)) {
		return defaultModel, nil
	}
	s.model = string(data)
	return s.model, nil
}

func (s *Service) SetDefaultModel(model string) error {
	if !validModel(model) {
		return errors.New("enter an OpenRouter model ID in provider/model format")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	path, err := s.path("model")
	if err != nil {
		return err
	}
	if err := storage.WriteFile(path, []byte(model)); err != nil {
		return fmt.Errorf("save OpenRouter model preference: %w", err)
	}
	s.model = model
	return nil
}

type modelRecord struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	ContextLength int    `json:"context_length"`
	Pricing       struct {
		Prompt     string `json:"prompt"`
		Completion string `json:"completion"`
	} `json:"pricing"`
}

func (s *Service) Models(ctx context.Context) ([]domain.AIModel, error) {
	s.catalogMu.Lock()
	defer s.catalogMu.Unlock()
	if s.now().Before(s.expires) {
		return slices.Clone(s.catalog), nil
	}
	var response struct {
		Data []modelRecord `json:"data"`
	}
	if err := s.request(ctx, "GET", "/api/v1/models?sort=most-popular&input_modalities=text", "", nil, &response); err != nil {
		return nil, err
	}
	models := make([]domain.AIModel, 0, len(response.Data))
	seen := make(map[string]bool)
	for _, model := range response.Data {
		if !catalogModel(model.ID) || seen[model.ID] {
			continue
		}
		seen[model.ID] = true
		models = append(models, domain.AIModel{
			ID: model.ID, Name: model.Name, ContextLength: model.ContextLength,
			InputPrice: perMillion(model.Pricing.Prompt), OutputPrice: perMillion(model.Pricing.Completion),
		})
	}
	s.catalog, s.expires = models, s.now().Add(cacheTTL)
	return slices.Clone(models), nil
}

func perMillion(value string) float64 {
	price, err := strconv.ParseFloat(value, 64)
	if err != nil || !finite(price) || price < 0 || !finite(price*1e6) {
		return -1
	}
	return price * 1e6
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type completionRequest struct {
	Model     string               `json:"model"`
	Messages  []message            `json:"messages"`
	MaxTokens int                  `json:"max_completion_tokens"`
	Stream    bool                 `json:"stream,omitempty"`
	Reasoning *completionReasoning `json:"reasoning,omitempty"`
}

type completionReasoning struct {
	Effort  string `json:"effort"`
	Exclude bool   `json:"exclude"`
}

type completionResult struct {
	Error   *struct{} `json:"error"`
	Choices []struct {
		Message      message   `json:"message"`
		Delta        message   `json:"delta"`
		Error        *struct{} `json:"error"`
		FinishReason string    `json:"finish_reason"`
	} `json:"choices"`
}

type responseError int

func (e responseError) Error() string {
	switch e {
	case 401:
		return "OpenRouter rejected the connection. Reconnect in Settings."
	case 402:
		return "OpenRouter reported insufficient credits."
	case 429:
		return "OpenRouter rate limit reached. Try again shortly."
	case 408, 504, 524:
		return "OpenRouter timed out. Try again or choose a faster model."
	default:
		return fmt.Sprintf("OpenRouter request failed (HTTP %d).", e)
	}
}

func (s *Service) complete(ctx context.Context, body completionRequest) (string, error) {
	if !validModel(body.Model) {
		return "", errors.New("invalid OpenRouter model ID")
	}
	key, source, err := s.credentials()
	if err != nil {
		return "", err
	}
	if key == "" {
		return "", errors.New("connect OpenRouter to use AI")
	}
	answer, err := s.readCompletion(ctx, key, body)
	if errors.Is(err, responseError(401)) && source == "oauth" {
		if invalidateErr := s.invalidate(key); invalidateErr != nil {
			return "", errors.Join(err, invalidateErr)
		}
	}
	if err != nil {
		return strings.TrimSpace(answer), err
	}
	if strings.TrimSpace(answer) == "" {
		return "", errors.New("OpenRouter returned an empty answer")
	}
	return strings.TrimSpace(answer), nil
}

func (s *Service) readCompletion(ctx context.Context, key string, body completionRequest) (string, error) {
	if body.Stream {
		var answer string
		err := s.exchange(ctx, "POST", chatEndpoint, key, glyphContentType, body, func(reader io.Reader) error {
			var err error
			answer, err = readGlyphStream(reader)
			return err
		})
		return answer, err
	}
	var result completionResult
	if err := s.request(ctx, "POST", chatEndpoint, key, body, &result); err != nil {
		return "", err
	}
	if result.Error != nil || len(result.Choices) > 0 && result.Choices[0].Error != nil {
		return "", errors.New("OpenRouter could not complete the request. Try again or choose another model.")
	}
	if len(result.Choices) == 0 {
		return "", nil
	}
	return result.Choices[0].Message.Content, nil
}

func (s *Service) request(ctx context.Context, method, path, key string, payload, result any) error {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	return s.exchange(ctx, method, path, key, jsonContentType, payload, func(reader io.Reader) error {
		data, err := io.ReadAll(io.LimitReader(reader, 4<<20))
		if err != nil {
			return responseReadError(err)
		}
		if err := json.Unmarshal(data, result); err != nil {
			return errors.New("OpenRouter returned invalid JSON")
		}
		return nil
	})
}

func (s *Service) exchange(ctx context.Context, method, path, key, accept string, payload any, read func(io.Reader) error) error {
	var body []byte
	if payload != nil {
		var err error
		body, err = json.Marshal(payload)
		if err != nil {
			return fmt.Errorf("encode OpenRouter request: %w", err)
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, s.baseURL+path, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("build OpenRouter request: %w", err)
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("Content-Type", jsonContentType)
	req.Header.Set("HTTP-Referer", asciiHeader("https://github.com/Mitta205/Folio_V2"))
	req.Header.Set("X-OpenRouter-Title", "Folio V2")
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	resp, err := s.client.Do(req)
	if err != nil {
		if err := contextRequestError(ctx); err != nil {
			return err
		}
		return errors.New("could not reach OpenRouter")
	}
	var readErr error
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		readErr = responseError(resp.StatusCode)
	} else {
		readErr = read(resp.Body)
	}
	if err := resp.Body.Close(); err != nil && readErr == nil {
		readErr = responseReadError(err)
	}
	if err := contextRequestError(ctx); err != nil {
		return err
	}
	return readErr
}

func contextRequestError(ctx context.Context) error {
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return fmt.Errorf("OpenRouter timed out (%w). Try again or choose a faster model.", context.DeadlineExceeded)
	}
	return ctx.Err()
}

func responseReadError(err error) error {
	if errors.Is(err, io.ErrUnexpectedEOF) {
		return fmt.Errorf("OpenRouter disconnected before the response finished: %w", io.ErrUnexpectedEOF)
	}
	return errors.New("Could not read the OpenRouter response. Try again.")
}
