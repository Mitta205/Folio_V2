package storage

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

type Store struct {
	root string
}

func New(root string) *Store {
	return &Store{root: root}
}

func (s *Store) path(parts ...string) (string, error) {
	root := s.root
	if root == "" {
		config, err := os.UserConfigDir()
		if err != nil {
			return "", fmt.Errorf("locate Folio storage: %w", err)
		}
		root = filepath.Join(config, "Folio V2")
	}
	return filepath.Join(append([]string{root}, parts...)...), nil
}

func validID(id string) bool {
	return len(id) > 0 && len(id) <= 64 && strings.IndexFunc(id, func(r rune) bool {
		return !(r >= 'A' && r <= 'Z' || r >= '0' && r <= '9')
	}) == -1
}

func (s *Store) draftPath(id string) (string, error) {
	if !validID(id) {
		return "", fmt.Errorf("invalid draft ID")
	}
	return s.path("drafts", id+".folio")
}
