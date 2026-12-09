package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"Folio_V2/internal/domain"
)

type storedFont struct {
	Font domain.StudioFont `json:"font"`
	Data []byte            `json:"data"`
}

func familyFontID(family string) string {
	hash := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(family))))
	return strings.ToUpper(hex.EncodeToString(hash[:16]))
}

func (s *Store) SaveFonts(assets []domain.FontAsset) ([]domain.StudioFont, error) {
	if len(assets) == 0 || strings.TrimSpace(assets[0].Family) == "" {
		return nil, fmt.Errorf("cannot save an empty font family")
	}
	id := familyFontID(assets[0].Family)
	path, err := s.path("fonts", id+".json")
	if err != nil {
		return nil, err
	}
	existing, err := readFontFamily(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	result := make([]domain.StudioFont, 0, len(assets))
	for _, asset := range assets {
		if familyFontID(asset.Family) != id || len(asset.Data) == 0 {
			return nil, fmt.Errorf("font batch contains an invalid face")
		}
		asset.ID = id + fontStyleID(asset.Style)
		if !validID(asset.ID) {
			return nil, fmt.Errorf("invalid font face identifier")
		}
		row := storedFont{asset.StudioFont, asset.Data}
		if i := slices.IndexFunc(existing, func(item storedFont) bool { return item.Font.ID == asset.ID }); i >= 0 {
			row.Font.Aliases = appendUnique(existing[i].Font.Aliases, row.Font.Aliases)
			existing[i] = row
		} else {
			existing = append(existing, row)
		}
		result = append(result, row.Font)
	}
	return result, writeFontFamily(path, existing)
}

func appendUnique(existing, additions []string) []string {
	for _, name := range additions {
		if name != "" && !slices.Contains(existing, name) {
			existing = append(existing, name)
		}
	}
	return existing
}

func fontStyleID(style domain.FontStyle) string {
	return strings.ToUpper(strings.ReplaceAll(string(style), " ", ""))
}

func readFontFamily(path string) ([]storedFont, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read saved font family: %w", err)
	}
	var result []storedFont
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, fmt.Errorf("decode saved font family: %w", err)
	}
	return result, nil
}

func writeFontFamily(path string, family []storedFont) error {
	data, err := json.Marshal(family)
	if err != nil {
		return fmt.Errorf("encode saved font family: %w", err)
	}
	return WriteFile(path, data)
}

func (s *Store) LoadFonts() ([]domain.FontAsset, error) {
	dir, err := s.path("fonts")
	if err != nil {
		return nil, err
	}
	results := []domain.FontAsset{}
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return results, nil
	}
	if err != nil {
		return nil, fmt.Errorf("list saved font families: %w", err)
	}
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".json") || !validID(strings.TrimSuffix(name, ".json")) {
			continue
		}
		faces, err := readFontFamily(filepath.Join(dir, name))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		for _, face := range faces {
			results = append(results, domain.FontAsset{StudioFont: face.Font, Data: face.Data})
		}
	}
	return results, nil
}

func (s *Store) RemoveFont(id string) error {
	if len(id) <= 32 || !validID(id) {
		return fmt.Errorf("invalid font identifier")
	}
	path, err := s.path("fonts", id[:32]+".json")
	if err != nil {
		return err
	}
	faces, err := readFontFamily(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	remaining := slices.DeleteFunc(faces, func(row storedFont) bool { return row.Font.ID == id })
	if len(remaining) > 0 {
		return writeFontFamily(path, remaining)
	}
	if err := os.Remove(path); err != nil {
		return fmt.Errorf("remove saved font family: %w", err)
	}
	return nil
}
