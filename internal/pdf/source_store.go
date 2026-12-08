package pdf

import (
	"bytes"
	"context"
	"crypto/rand"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"Folio_V2/internal/domain"
)

type source struct {
	document *domain.StudioDocument
	data     []byte
	ctx      context.Context
	stop     context.CancelFunc
	mu       sync.Mutex
	jobs     map[int]renderJob
}

type sourceStore struct {
	mu      sync.RWMutex
	current *source
}

func (s *sourceStore) replace(ctx context.Context, name string, data []byte, pages []domain.PageDescriptor) *domain.StudioDocument {
	id := rand.Text()
	doc := domain.StudioDocument{
		ID:     id,
		Title:  strings.TrimSuffix(name, filepath.Ext(name)),
		Source: domain.SourceMeta{ID: id, FileName: name},
		Pages:  slices.Clone(pages),
	}
	lifetime, stop := context.WithCancel(ctx)

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.current != nil {
		s.current.stop()
	}
	s.current = &source{
		document: &doc,
		data:     bytes.Clone(data),
		ctx:      lifetime,
		stop:     stop,
		jobs:     make(map[int]renderJob),
	}
	result := doc
	result.Pages = slices.Clone(doc.Pages)
	return &result
}

func (s *sourceStore) get(id string) *source {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.current != nil && s.current.document.ID == id {
		return s.current
	}
	return nil
}

type Service struct {
	sources  sourceStore
	renderer PageRenderer
}

func NewService(renderer PageRenderer) *Service {
	return &Service{renderer: renderer}
}

func (s *Service) OpenFile(ctx context.Context, path string) (*domain.StudioDocument, error) {
	if err := validateExtension(path); err != nil {
		return nil, fmt.Errorf("open PDF: %w", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil, fmt.Errorf("locate PDF: %w", err)
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("open PDF: choose a regular file")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read PDF: %w", err)
	}
	return s.open(ctx, filepath.Base(path), data)
}

func (s *Service) OpenSample(ctx context.Context, id string) (*domain.StudioDocument, error) {
	name, data, err := generateSample(ctx, id)
	if err != nil {
		return nil, err
	}
	return s.open(ctx, name+".pdf", data)
}

func (s *Service) open(ctx context.Context, name string, data []byte) (*domain.StudioDocument, error) {
	pages, err := validatePDF(ctx, name, data)
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", name, err)
	}
	return s.sources.replace(ctx, name, data, pages), nil
}
