package ai

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/storage"
)

const (
	callbackPath = "/auth/openrouter/callback"
	keyTTL       = 90 * 24 * time.Hour
	verifierTTL  = 10 * time.Minute
)

type authorization struct {
	callback, state, verifier string
	ctx                       context.Context
	cancel                    context.CancelFunc
	expires                   time.Time
}

type savedSession struct {
	Key     string    `json:"key"`
	Expires time.Time `json:"expires"`
}

func (s *Service) Status() (domain.OpenRouterStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, source, err := s.readCredentials()
	if err != nil {
		return domain.OpenRouterStatus{}, err
	}
	model, err := s.defaultModel()
	if err != nil {
		return domain.OpenRouterStatus{}, err
	}
	status := domain.OpenRouterStatus{Source: source, DefaultModel: model, Error: s.oauthErr}
	if s.oauth != nil {
		status.CallbackURL = s.oauth.callback
	}
	return status, nil
}

func (s *Service) BeginOAuth(parent context.Context) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := parent.Err(); err != nil {
		return "", err
	}
	if s.oauth != nil && s.oauth.ctx.Err() == nil && s.now().Before(s.oauth.expires) {
		return s.authURL(s.oauth), nil
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return "", fmt.Errorf("start OpenRouter callback listener: %w", err)
	}
	ctx, cancel := context.WithTimeout(parent, verifierTTL)
	attempt := &authorization{
		callback: "http://" + listener.Addr().String() + callbackPath,
		state:    rand.Text(), verifier: rand.Text() + rand.Text(), ctx: ctx, cancel: cancel, expires: s.now().Add(verifierTTL),
	}
	s.oauth, s.oauthErr = attempt, ""
	go s.serveOAuth(listener, attempt)
	return s.authURL(attempt), nil
}

func (s *Service) authURL(attempt *authorization) string {
	digest := sha256.Sum256([]byte(attempt.verifier))
	return s.baseURL + "/auth?" + (url.Values{
		"callback_url": {attempt.callback}, "state": {attempt.state}, "key_label": {"Folio V2"},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(digest[:])},
		"code_challenge_method": {"S256"}, "expiration": {"90-days"},
	}).Encode()
}

func (s *Service) serveOAuth(listener net.Listener, attempt *authorization) {
	server := &http.Server{
		ReadHeaderTimeout: 5 * time.Second, MaxHeaderBytes: 16 << 10,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			s.callback(listener.Addr().String(), attempt, w, r)
		}),
	}
	stop := context.AfterFunc(attempt.ctx, func() {
		s.mu.Lock()
		if s.oauth == attempt {
			s.oauth, s.oauthErr = nil, "OpenRouter authorization expired. Please try again."
		}
		s.mu.Unlock()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(ctx); err != nil {
			if closeErr := server.Close(); closeErr != nil {
				log.Printf("stop OpenRouter callback listener: %v", errors.Join(err, closeErr))
			}
		}
	})
	if err := server.Serve(listener); !errors.Is(err, http.ErrServerClosed) {
		if err := s.finishOAuth(attempt, "", err); err != nil && !errors.Is(err, context.Canceled) {
			log.Printf("serve OpenRouter callback: %v", err)
		}
	}
	// If shutdown has started, let it drain the callback response.
	if attempt.ctx.Err() == nil {
		stop()
	}
}

func (s *Service) callback(host string, attempt *authorization, w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
	if r.Host != host || (r.URL.Path != callbackPath && r.URL.Path != callbackPath+"/") {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	query := r.URL.Query()
	code := query.Get("code")
	verifier := s.takeVerifier(attempt, query.Get("state"), code)
	if verifier == "" {
		http.Error(w, "Invalid or expired Folio authorization.", http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(attempt.ctx, 25*time.Second)
	defer cancel()
	var response struct {
		Key string `json:"key"`
	}
	err := s.request(ctx, "POST", "/api/v1/auth/keys", "", map[string]string{
		"code": code, "code_verifier": verifier, "code_challenge_method": "S256",
	}, &response)
	if err == nil && (response.Key == "" || len(response.Key) > 1024 || asciiHeader(response.Key) != response.Key ||
		strings.Contains(response.Key, " ")) {
		err = errors.New("invalid OpenRouter key")
	}
	if err := s.finishOAuth(attempt, response.Key, err); err != nil {
		http.Error(w, "Folio could not complete OpenRouter authorization. Return to Folio to try again.", http.StatusBadGateway)
		return
	}
	// A static response keeps both the authorization code and the key out of HTML and JavaScript.
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	if _, err := fmt.Fprintln(w, "OpenRouter is connected. You can close this tab and return to Folio."); err != nil {
		return
	}
}

func (s *Service) takeVerifier(attempt *authorization, state, code string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if code == "" || len(code) > 2048 || s.oauth != attempt || attempt.ctx.Err() != nil ||
		!s.now().Before(attempt.expires) || subtle.ConstantTimeCompare([]byte(state), []byte(attempt.state)) != 1 {
		return ""
	}
	verifier := attempt.verifier
	attempt.verifier = ""
	return verifier
}

func (s *Service) finishOAuth(attempt *authorization, key string, err error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.oauth != attempt || attempt.ctx.Err() != nil {
		return context.Canceled
	}
	defer attempt.cancel()
	s.oauth = nil
	if err == nil {
		err = s.saveSession(key)
	}
	if err != nil {
		s.oauthErr = "OpenRouter authorization could not be completed. Please try again."
	}
	return err
}

func (s *Service) Disconnect() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.oauth != nil {
		s.oauth.cancel()
		s.oauth = nil
	}
	s.oauthErr = ""
	return s.removeSession()
}

func (s *Service) credentials() (key, source string, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.readCredentials()
}

func (s *Service) readCredentials() (key, source string, err error) {
	session, err := s.loadSession()
	if err != nil {
		return "", "", err
	}
	if session.Key != "" {
		if s.now().Before(session.Expires) {
			return session.Key, "oauth", nil
		}
		if err := s.removeSession(); err != nil {
			return "", "", err
		}
	}
	if key := strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY")); key != "" {
		return key, "environment", nil
	}
	return "", "", nil
}

func (s *Service) loadSession() (savedSession, error) {
	var session savedSession
	path, err := s.path(filepath.Join("credentials", "session.json"))
	if err != nil {
		return session, err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return session, nil
	}
	if err != nil {
		return session, fmt.Errorf("read OpenRouter session: %w", err)
	}
	if json.Unmarshal(data, &session) != nil {
		return savedSession{}, s.removeSession()
	}
	return session, nil
}

func (s *Service) invalidate(key string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	session, err := s.loadSession()
	if err != nil || session.Key != key {
		return err
	}
	return s.removeSession()
}

func (s *Service) removeSession() error {
	path, err := s.path(filepath.Join("credentials", "session.json"))
	if err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("remove OpenRouter session: %w", err)
	}
	return nil
}

func (s *Service) saveSession(key string) error {
	path, err := s.path(filepath.Join("credentials", "session.json"))
	if err != nil {
		return err
	}
	if err := privateDirectory(filepath.Dir(path)); err != nil {
		return fmt.Errorf("protect OpenRouter session directory: %w", err)
	}
	data, err := json.Marshal(savedSession{Key: key, Expires: s.now().Add(keyTTL)})
	if err != nil {
		return fmt.Errorf("encode OpenRouter session: %w", err)
	}
	return storage.WriteFile(path, data)
}

func privateDirectory(dir string) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	if runtime.GOOS != "windows" {
		return os.Chmod(dir, 0700)
	}
	// Windows ignores Unix privacy bits. Restrict inheritance before writing the 0600 file.
	account, err := user.Current()
	if err != nil {
		return err
	}
	systemRoot := os.Getenv("SystemRoot")
	if systemRoot == "" {
		return errors.New("Windows system directory is unavailable")
	}
	return exec.Command(filepath.Join(systemRoot, "System32", "icacls.exe"), dir,
		"/inheritance:r", "/grant:r", "*"+account.Uid+":(OI)(CI)F").Run()
}
