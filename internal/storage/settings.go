package storage

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"

	"Folio_V2/internal/domain"
)

func (s *Store) LoadSettings() (domain.StudioPreferences, error) {
	settings := domain.DefaultPreferences()
	path, err := s.path("settings.json")
	if err != nil {
		return settings, err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return settings, nil
	}
	if err != nil {
		return settings, fmt.Errorf("read settings: %w", err)
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		return domain.DefaultPreferences(), fmt.Errorf("read settings: %w", err)
	}
	if err := validateSettings(settings); err != nil {
		return domain.DefaultPreferences(), err
	}
	return settings, nil
}

func (s *Store) SaveSettings(settings domain.StudioPreferences) error {
	if err := validateSettings(settings); err != nil {
		return err
	}
	path, err := s.path("settings.json")
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		return fmt.Errorf("encode settings: %w", err)
	}
	return WriteFile(path, data)
}

func validateSettings(settings domain.StudioPreferences) error {
	appearance := settings.Appearance
	switch {
	case settings.Language != "en" && settings.Language != "nl":
		return fmt.Errorf("unknown interface language %q", settings.Language)
	case !slices.Contains([]domain.Theme{"light", "warm", "dark"}, appearance.Theme):
		return fmt.Errorf("unknown theme %q", appearance.Theme)
	case !slices.Contains([]domain.Accent{"blue", "emerald", "indigo", "graphite", "crimson", "amber"}, appearance.Accent):
		return fmt.Errorf("unknown accent %q", appearance.Accent)
	case !slices.Contains([]domain.Density{"comfortable", "compact"}, appearance.Density):
		return fmt.Errorf("unknown interface density %q", appearance.Density)
	case !slices.Contains([]string{"75", "100", "115", "125", "150", "fit"}, settings.StartupZoom):
		return fmt.Errorf("invalid startup zoom")
	case !slices.Contains([]int{10, 15, 25}, settings.ZoomStep):
		return fmt.Errorf("invalid zoom step")
	case !slices.Contains([]int{25, 50, 80, 100}, settings.HistoryLimit):
		return fmt.Errorf("invalid history limit")
	case !slices.Contains([]int{600, 2000, 5000}, settings.AutosaveMS):
		return fmt.Errorf("invalid auto-save interval")
	}
	return nil
}
