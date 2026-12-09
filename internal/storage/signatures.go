package storage

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"strings"

	"Folio_V2/internal/domain"
)

func (s *Store) SaveSignature(image string) (domain.Signature, error) {
	const prefix = "data:image/png;base64,"
	if !strings.HasPrefix(image, prefix) || len(image) > 24<<20 {
		return domain.Signature{}, fmt.Errorf("invalid signature image")
	}
	data, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(image, prefix))
	if err != nil {
		return domain.Signature{}, fmt.Errorf("decode signature: %w", err)
	}
	size, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return domain.Signature{}, fmt.Errorf("read signature dimensions: %w", err)
	}
	if size.Width > 4096 || size.Height > 4096 {
		return domain.Signature{}, fmt.Errorf("signature image is too large")
	}
	if _, err := png.Decode(bytes.NewReader(data)); err != nil {
		return domain.Signature{}, fmt.Errorf("read signature pixels: %w", err)
	}
	signature := domain.Signature{ID: rand.Text(), Image: image, AspectRatio: float64(size.Width) / float64(size.Height)}
	path, err := s.path("signatures", signature.ID+".json")
	if err != nil {
		return domain.Signature{}, err
	}
	payload, err := json.Marshal(signature)
	if err != nil {
		return domain.Signature{}, fmt.Errorf("encode signature: %w", err)
	}
	if err := WriteFile(path, payload); err != nil {
		return domain.Signature{}, err
	}
	return signature, nil
}

func (s *Store) ListSignatures() ([]domain.Signature, error) {
	dir, err := s.path("signatures")
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return []domain.Signature{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("list signatures: %w", err)
	}
	result := make([]domain.Signature, 0, len(entries))
	for _, entry := range entries {
		id, ok := strings.CutSuffix(entry.Name(), ".json")
		if !ok || !validID(id) || !entry.Type().IsRegular() {
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("read saved signature: %w", err)
		}
		var signature domain.Signature
		if err := json.Unmarshal(data, &signature); err == nil && signature.ID == id &&
			signature.AspectRatio > 0 && strings.HasPrefix(signature.Image, "data:image/png;base64,") {
			result = append(result, signature)
		}
	}
	return result, nil
}

func (s *Store) DeleteSignature(id string) error {
	if !validID(id) {
		return fmt.Errorf("invalid signature ID")
	}
	path, err := s.path("signatures", id+".json")
	if err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("delete signature: %w", err)
	}
	return nil
}
