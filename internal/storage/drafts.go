package storage

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"slices"
	"sort"
	"strings"
	"time"

	"Folio_V2/internal/domain"
)

type DraftInfo struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	PageCount int    `json:"pageCount"`
	EditCount int    `json:"editCount"`
	UpdatedMS int64  `json:"updatedMs"`
}

type draftManifest struct {
	State     domain.DocumentState `json:"state"`
	UpdatedMS int64                `json:"updatedMs"`
}

func (s *Store) SaveDraft(state domain.DocumentState, sources map[string][]byte) error {
	path, err := s.draftPath(state.ID)
	if err != nil {
		return err
	}
	if err := validateDraft(state); err != nil {
		return err
	}
	err = atomicWrite(path, func(writer io.Writer) error {
		archive := zip.NewWriter(writer)
		return errors.Join(writeDraft(archive, state, sources), archive.Close())
	})
	if err != nil {
		return fmt.Errorf("save draft %q: %w", state.Title, err)
	}
	return nil
}

func writeDraft(archive *zip.Writer, state domain.DocumentState, sources map[string][]byte) error {
	entry, err := archive.Create("document.json")
	if err != nil {
		return err
	}
	if err := json.NewEncoder(entry).Encode(draftManifest{State: state, UpdatedMS: time.Now().UnixMilli()}); err != nil {
		return err
	}
	for _, id := range draftSources(state) {
		if len(sources[id]) == 0 {
			return fmt.Errorf("draft source %s is missing", id)
		}
		entry, err := archive.CreateHeader(&zip.FileHeader{Name: "sources/" + id + ".pdf", Method: zip.Store})
		if err != nil {
			return err
		}
		if _, err := entry.Write(sources[id]); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) LoadDraft(id string) (state domain.DocumentState, sources map[string][]byte, err error) {
	path, err := s.draftPath(id)
	if err != nil {
		return state, nil, err
	}
	archive, err := zip.OpenReader(path)
	if err != nil {
		return state, nil, fmt.Errorf("open draft: %w", err)
	}
	defer func() { err = errors.Join(err, archive.Close()) }()
	manifest, err := readManifest(&archive.Reader, id)
	if err != nil {
		return state, nil, err
	}
	state = manifest.State
	sources = make(map[string][]byte)
	for _, source := range draftSources(state) {
		data, err := readEntry(&archive.Reader, "sources/"+source+".pdf")
		if err != nil {
			return state, nil, fmt.Errorf("read original draft source: %w", err)
		}
		sources[source] = data
	}
	return state, sources, nil
}

func (s *Store) ListDrafts() ([]DraftInfo, error) {
	drafts := []DraftInfo{}
	path, err := s.path("drafts")
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(path)
	if errors.Is(err, os.ErrNotExist) {
		return drafts, nil
	}
	if err != nil {
		return nil, fmt.Errorf("list drafts: %w", err)
	}
	for _, entry := range entries {
		id, found := strings.CutSuffix(entry.Name(), ".folio")
		if entry.IsDir() || !found || !validID(id) {
			continue
		}
		manifest, err := s.inspectDraft(id)
		if err != nil {
			// Each draft is independent. A damaged archive should leave the others available.
			continue
		}
		drafts = append(drafts, DraftInfo{
			ID: id, Title: manifest.State.Title, PageCount: len(manifest.State.Pages),
			EditCount: manifest.State.EditCount, UpdatedMS: manifest.UpdatedMS,
		})
	}
	sort.SliceStable(drafts, func(i, j int) bool { return drafts[i].UpdatedMS > drafts[j].UpdatedMS })
	return drafts, nil
}

func (s *Store) DeleteDraft(id string) error {
	path, err := s.draftPath(id)
	if err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("remove draft: %w", err)
	}
	return nil
}

func (s *Store) inspectDraft(id string) (manifest draftManifest, err error) {
	path, err := s.draftPath(id)
	if err != nil {
		return manifest, err
	}
	archive, err := zip.OpenReader(path)
	if err != nil {
		return manifest, err
	}
	defer func() { err = errors.Join(err, archive.Close()) }()
	return readManifest(&archive.Reader, id)
}

func readManifest(archive *zip.Reader, id string) (draftManifest, error) {
	var manifest draftManifest
	data, err := readEntry(archive, "document.json")
	if err != nil {
		return manifest, fmt.Errorf("read draft metadata: %w", err)
	}
	if err := json.Unmarshal(data, &manifest); err != nil {
		return manifest, fmt.Errorf("decode draft metadata: %w", err)
	}
	if manifest.State.ID != id {
		return manifest, fmt.Errorf("draft ID does not match the file")
	}
	return manifest, validateDraft(manifest.State)
}

func readEntry(archive *zip.Reader, name string) (data []byte, err error) {
	entry, err := archive.Open(name)
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, entry.Close()) }()
	return io.ReadAll(entry)
}

func validateDraft(state domain.DocumentState) error {
	if !validID(state.ID) || strings.TrimSpace(state.Title) == "" || len(state.Pages) == 0 || state.EditCount < 0 {
		return fmt.Errorf("invalid draft metadata")
	}
	ids := make(map[string]bool, len(state.Pages))
	for _, page := range state.Pages {
		if !validID(page.ID) || ids[page.ID] || page.SourceID != "" && !validID(page.SourceID) {
			return fmt.Errorf("invalid draft page reference")
		}
		ids[page.ID] = true
	}
	return nil
}

func draftSources(state domain.DocumentState) []string {
	ids := make([]string, 0)
	for _, page := range state.Pages {
		if page.SourceID != "" && !slices.Contains(ids, page.SourceID) {
			ids = append(ids, page.SourceID)
		}
	}
	return ids
}
