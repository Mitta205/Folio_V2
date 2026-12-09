package ai

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
	"golang.org/x/image/font/sfnt"
)

func mockService(t *testing.T, handler http.HandlerFunc) *Service {
	t.Helper()
	t.Setenv("OPENROUTER_API_KEY", "environment-test-key")
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	service := NewService(t.TempDir())
	service.baseURL = server.URL
	return service
}

func TestEC32EC33OAuthPKCE(t *testing.T) {
	for _, slash := range []string{"", "/"} {
		t.Run("callback"+slash, func(t *testing.T) {
			received := make(chan map[string]string, 1)
			release := make(chan struct{})
			defer close(release)
			var exchanges atomic.Int32
			s := mockService(t, func(w http.ResponseWriter, r *http.Request) {
				if r.Method != "POST" || r.URL.Path != "/api/v1/auth/keys" || r.Header.Get("Authorization") != "" {
					t.Errorf("unexpected key exchange request: %s %s", r.Method, r.URL.Path)
				}
				var request map[string]string
				if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
					t.Error(err)
				}
				exchanges.Add(1)
				received <- request
				<-release
				writeJSON(t, w, map[string]string{"key": "saved-test-key"})
			})
			var days atomic.Int64
			now := time.Now()
			s.now = func() time.Time { return now.Add(time.Duration(days.Load()) * 24 * time.Hour) }
			auth, err := s.BeginOAuth(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			parsed, err := url.Parse(auth)
			if err != nil {
				t.Fatal(err)
			}
			params := parsed.Query()
			callback := params.Get("callback_url") + slash
			if params.Get("code_challenge_method") != "S256" || params.Get("expiration") != "90-days" ||
				!strings.HasPrefix(callback, "http://127.0.0.1:") {
				t.Fatalf("unexpected OAuth parameters: %v", params)
			}
			assertCallback(t, netCall(t, callback+"?code=bad&state=wrong"), http.StatusBadRequest)
			correct := callback + "?code=valid&state=" + url.QueryEscape(params.Get("state"))
			days.Store(1)
			assertCallback(t, netCall(t, correct), http.StatusBadRequest)
			days.Store(0)
			response := make(chan *http.Response, 1)
			fail := make(chan error, 1)
			go func() {
				res, err := (&http.Client{Timeout: 10 * time.Second}).Get(correct)
				if err != nil {
					fail <- err
					return
				}
				response <- res
			}()
			select {
			case err := <-fail:
				t.Fatal(err)
			case request := <-received:
				digest := sha256.Sum256([]byte(request["code_verifier"]))
				if base64.RawURLEncoding.EncodeToString(digest[:]) != params.Get("code_challenge") ||
					request["code"] != "valid" || request["code_challenge_method"] != "S256" {
					t.Fatalf("incorrect PKCE exchange: %v", request)
				}
			case <-time.After(5 * time.Second):
				t.Fatal("no OAuth exchange started")
			}
			assertCallback(t, netCall(t, correct), http.StatusBadRequest)
			release <- struct{}{}
			assertCallback(t, <-response, http.StatusOK)
			if exchanges.Load() != 1 {
				t.Fatal("authorization code was exchanged more than once")
			}
			status, err := s.Status()
			wire, _ := json.Marshal(status)
			if err != nil || status.Source != "oauth" || status.CallbackURL != "" || strings.Contains(string(wire), "saved-test-key") {
				t.Fatalf("invalid public status: %s, %v", wire, err)
			}
			path := filepath.Join(s.directory, "credentials", "session.json")
			info, err := os.Stat(path)
			if err != nil || (runtime.GOOS != "windows" && info.Mode().Perm() != 0600) {
				t.Fatalf("incorrect session permissions: %v, %v", info, err)
			}
			days.Store(90)
			status, err = s.Status()
			if err != nil || status.Source != "environment" {
				t.Fatalf("expired session was not discarded: %+v, %v", status, err)
			}
			if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("expired secret is still on disk: %v", err)
			}
		})
	}
}

func netCall(t *testing.T, address string) *http.Response {
	t.Helper()
	resp, err := (&http.Client{Timeout: 5 * time.Second}).Get(address)
	if err != nil {
		t.Fatal(err)
	}
	return resp
}

func assertCallback(t *testing.T, response *http.Response, want int) {
	t.Helper()
	body, readErr := io.ReadAll(response.Body)
	if err := errors.Join(readErr, response.Body.Close()); err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != want || strings.Contains(string(body), "saved-test-key") || strings.Contains(string(body), "<script") {
		t.Fatalf("unexpected callback status or output: %d %q", response.StatusCode, body)
	}
}

func TestEC34ModelCatalogAndDefaults(t *testing.T) {
	var calls atomic.Int32
	s := mockService(t, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Path != "/api/v1/models" {
			t.Errorf("unexpected catalog path: %s", r.URL.Path)
		}
		pricing := json.RawMessage(`{"prompt":"0.000002","completion":"0.000003","overrides":[{"prompt":"0.000001"}]}`)
		var values []map[string]any
		for _, id := range []string{"vendor/model", "vendor/model", "vendor/model:batch", "vendor/model:tee",
			"vendor/model:nitro", "vendor/model:floor", "vendor/model:extended", "vendor/model:free", "modèl/id", "a/b/c"} {
			values = append(values, map[string]any{"id": id, "context_length": 24000, "pricing": pricing})
		}
		writeJSON(t, w, map[string]any{"data": values})
	})
	now := time.Now()
	s.now = func() time.Time { return now }
	models, err := s.Models(t.Context())
	if err != nil || len(models) != 2 || models[1].ID != "vendor/model:free" || models[0].InputPrice != 2 || models[0].OutputPrice != 3 {
		t.Fatalf("invalid catalog: %v, %v", models, err)
	}
	models[0].Name = "changed"
	models, err = s.Models(t.Context())
	if err != nil || calls.Load() != 1 || models[0].Name == "changed" {
		t.Fatal("model catalog was not correctly cached")
	}
	now = now.Add(30 * time.Minute)
	if _, err := s.Models(t.Context()); err != nil || calls.Load() != 2 {
		t.Fatalf("catalog did not refresh after TTL: %v", err)
	}
	if err := s.SetDefaultModel("vendor/custom-1:free"); err != nil {
		t.Fatal(err)
	}
	status, err := NewService(s.directory).Status()
	if err != nil || status.DefaultModel != "vendor/custom-1:free" || s.SetDefaultModel("x/with spaces") == nil {
		t.Fatalf("model preference or slug validation failed: %+v, %v", status, err)
	}
	if asciiHeader("Folio-é\r\nV2") != "Folio-V2" {
		t.Fatal("referer sanitization failed")
	}
}

func TestEC34AssistantLimitsAndProposals(t *testing.T) {
	var calls atomic.Int32
	s := mockService(t, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		request := chatRequest(t, r, "vendor/model")
		var input struct{ DocumentBlocks []domain.AssistantBlock }
		if err := json.Unmarshal([]byte(request.Messages[1].Content), &input); err != nil {
			t.Error(err)
		}
		if len(input.DocumentBlocks) != 160 || utf8.RuneCountInString(input.DocumentBlocks[0].Text) != 2500 {
			t.Errorf("invalid document context sizes: %d", len(input.DocumentBlocks))
		}
		answer := `{"edits":[{"blockId":"0","before":"spoofed","after":"New","reason":"Edit"},{"blockId":"0","after":"duplicate"},
			{"blockId":"1","after":"Unchanged"},{"blockId":"2","after":""},{"blockId":"unknown","after":"Unknown"},{"blockId":"160","after":"Too late"}]}`
		writeJSON(t, w, map[string]any{"choices": []any{map[string]any{"message": message{Role: "assistant", Content: answer}}}})
	})
	blocks := make([]domain.AssistantBlock, 165)
	for i := range blocks {
		blocks[i] = domain.AssistantBlock{ID: fmt.Sprint(i), Text: "Unchanged", Page: 1}
	}
	blocks[0].Text = strings.Repeat("é", 2500) + " suffix"
	request := domain.AssistantRequest{Prompt: strings.Repeat("ø", 4001), Model: "vendor/model", Mode: "edit"}
	if _, err := s.Assist(t.Context(), request, blocks); err == nil || calls.Load() != 0 {
		t.Fatal("oversized prompt reached OpenRouter")
	}
	request.Prompt = "Proofread"
	answer, err := s.Assist(t.Context(), request, blocks)
	if err != nil || len(answer.Edits) != 2 || answer.Edits[0].Before != blocks[0].Text ||
		answer.Edits[0].After != "New suffix" || answer.Edits[1].After != "" || answer.Edits[1].BlockID != "2" {
		t.Fatalf("unsafe or incorrect edit proposals: %d, %v", len(answer.Edits), err)
	}
}

func TestEC34GlyphLimitsAndOutline(t *testing.T) {
	const model = "deepseek/deepseek-v4.1-flash"
	var calls atomic.Int32
	s := mockService(t, func(w http.ResponseWriter, r *http.Request) {
		index := calls.Add(1) - 1
		request := chatRequest(t, r, model)
		var input glyphPrompt
		targets := [][]string{{"A", "X", "B"}, {"X"}, {"B"}}
		if err := json.Unmarshal([]byte(request.Messages[1].Content), &input); err != nil || int(index) >= len(targets) ||
			!slices.Equal(input.Characters, targets[index]) || input.Metrics.CapHeight != 700 || input.Metrics.Stem != 95 {
			t.Errorf("unexpected glyph batch %d: %v, %v", index, input.Characters, err)
			return
		}
		if !request.Stream || request.Reasoning == nil || request.Reasoning.Effort != "low" || !request.Reasoning.Exclude ||
			r.Header.Get("Accept") != glyphContentType {
			t.Error("DeepSeek glyph requests must use streaming with low reasoning effort")
		}
		answer, finish := fmt.Sprintf(`"glyphs":[{"character":%q,"advance":500,"path":"M0 0 H200 V400 H0 Z"}]}`, input.Characters[0]), "stop"
		if index == 0 {
			answer, finish = `"glyphs":[{"character":"A","advance":600,"path":"M0 0 L ¿300 0 Q450 250 300 700 L0 700 Z"},
				{"character":"X","advance":500,"path":"M20 20 H100 H200 Z"},
				{"character":"Y","advance":500,"path":"M0 0 H200 V400 H0 Z"},{"character":"B","path":"M0`, "length"
		}
		w.Header().Set("Content-Type", glyphContentType)
		const events = ": OPENROUTER PROCESSING\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"{\"}}]}\n\n" +
			"data: {\"choices\":\ndata: [{\"delta\":{\"content\":%q},\"finish_reason\":%q}]}\n\ndata: [DONE]\n\n"
		if _, err := fmt.Fprintf(w, events, answer, finish); err != nil {
			t.Error(err)
		}
	})
	family := referenceFont()
	request := domain.GlyphSynthesisRequest{Model: model, Family: family.Family, Style: domain.FontRegular}
	job := s.BeginGlyphJob(t.Context())
	defer s.StopGlyphJob(job)
	for _, invalid := range [][]string{make([]string, 25), {"A", "&"}, {"A", "1"}, {"A", "é"}} {
		request.Characters = invalid
		if _, err := s.Synthesize(job, request, family); err == nil || calls.Load() != 0 {
			t.Fatal("invalid glyph batch reached OpenRouter")
		}
	}
	request.Characters = []string{"A", "X", "B"}
	glyphs, err := s.Synthesize(job, request, family)
	if err != nil || calls.Load() != 3 || len(glyphs) != 3 || glyphs[0].Character != "A" || glyphs[0].Source != "AI" ||
		len(glyphs[0].Contours[0]) < 10 || glyphs[1].Character != "X" || glyphs[2].Character != "B" {
		t.Fatalf("glyph recovery produced %d glyphs in %d calls: %v", len(glyphs), calls.Load(), err)
	}
	family.Styles[0].Glyphs = append(family.Styles[0].Glyphs, glyphs...)
	font, err := pdf.CompileHybrid(t.Context(), family, domain.FontRegular, 0)
	if err != nil {
		t.Fatal(err)
	}
	compiled, err := sfnt.Parse(font.Data)
	if err != nil {
		t.Fatal(err)
	}
	if index, err := compiled.GlyphIndex(nil, 'A'); err != nil || index == 0 {
		t.Fatalf("compiled font is missing the AI glyph: %v", err)
	}
}

func TestGlyphSynthesisCancellationAndInterruptedResponse(t *testing.T) {
	running, canceled := make(chan struct{}), make(chan struct{})
	s := mockService(t, func(w http.ResponseWriter, r *http.Request) {
		if request := chatRequest(t, r, "vendor/model"); strings.Contains(request.Messages[1].Content, `"characters":["B"]`) {
			w.Header().Set("Content-Length", "100")
			return
		}
		w.(http.Flusher).Flush()
		close(running)
		<-r.Context().Done()
		close(canceled)
	})
	job := s.BeginGlyphJob(t.Context())
	request := domain.GlyphSynthesisRequest{Model: "vendor/model", Family: "Forge", Style: domain.FontRegular, Characters: []string{"A"}}
	e := make(chan error, 1)
	go func() {
		_, err := s.Synthesize(job, request, referenceFont())
		e <- err
	}()
	select {
	case <-running:
	case <-time.After(5 * time.Second):
		t.Fatal("glyph request did not start")
	}
	s.StopGlyphJob(job)
	if err := <-e; !errors.Is(err, context.Canceled) {
		t.Fatalf("glyph request did not cancel: %v", err)
	}
	select {
	case <-canceled:
	case <-time.After(5 * time.Second):
		t.Fatal("HTTP connection remained open after Stop")
	}
	request.Characters = []string{"B"}
	if glyphs, err := s.Synthesize(s.BeginGlyphJob(t.Context()), request, referenceFont()); len(glyphs) != 0 || !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("want an interrupted response with no glyphs, got %d glyphs and %v", len(glyphs), err)
	}
}

func referenceFont() domain.HybridFontFamily {
	glyph := domain.RetrievedGlyph{Character: "H", Advance: 600, Source: "PDF",
		Contours: [][]domain.GlyphPoint{{{X: 20}, {X: 20, Y: 700}, {X: 550, Y: 700}, {X: 550}}}}
	return domain.HybridFontFamily{Family: "Forge",
		Styles: []domain.StyleVariant{{Style: domain.FontRegular, Stem: 95, Glyphs: []domain.RetrievedGlyph{glyph}}}}
}

func chatRequest(t *testing.T, r *http.Request, model string) completionRequest {
	t.Helper()
	var request completionRequest
	if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
		t.Error(err)
	}
	if r.URL.Path != "/api/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer environment-test-key" ||
		request.Model != model || len(request.Messages) != 2 {
		t.Errorf("unexpected chat request: %s, %s", r.URL.Path, request.Model)
	}
	return request
}

func writeJSON(t *testing.T, w http.ResponseWriter, value any) {
	t.Helper()
	if err := json.NewEncoder(w).Encode(value); err != nil {
		t.Error(err)
	}
}
