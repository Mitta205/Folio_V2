package storage

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"sync"
	"testing"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf/testutil"
)

func TestEC26RestoreDraftWithSourcesAndKeepDocumentsIsolated(t *testing.T) {
	root := t.TempDir()
	store := New(root)
	source := testutil.Document(t)
	first := domain.DocumentState{ID: "FIRST", Title: "One", EditCount: 2, Pages: []domain.PageRef{
		{ID: "PAGEA", SourceID: "SOURCEA", Rotation: 90},
		{ID: "PAGEB"},
		{ID: "PAGEC", SourceID: "SOURCEB", Index: 1},
	}}
	second := domain.DocumentState{ID: "SECOND", Title: "Two", Pages: []domain.PageRef{{ID: "PAGED"}}}
	sources := map[string][]byte{"SOURCEA": source, "SOURCEB": bytes.Clone(source)}
	var saves sync.WaitGroup
	for _, state := range []domain.DocumentState{first, second} {
		saves.Go(func() {
			if err := store.SaveDraft(state, sources); err != nil {
				t.Error(err)
			}
		})
	}
	saves.Wait()
	store = New(root)
	restored, restoredSources, err := store.LoadDraft(first.ID)
	if err != nil || !reflect.DeepEqual(restored, first) || !reflect.DeepEqual(restoredSources, sources) {
		t.Fatalf("wrong restored draft or incomplete sources: %+v, %v", restored, err)
	}
	for _, data := range restoredSources {
		testutil.Validate(t, data)
	}
	got, _, err := store.LoadDraft(second.ID)
	if err != nil || !reflect.DeepEqual(got, second) {
		t.Fatalf("concurrent saves mixed documents: %+v, %v", got, err)
	}
	drafts, err := store.ListDrafts()
	if err != nil || len(drafts) != 2 {
		t.Fatalf("list drafts: %+v, %v", drafts, err)
	}
	if err := store.DeleteDraft(second.ID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.LoadDraft(second.ID); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("deleted draft still opens: %v", err)
	}
	if err := store.DeleteDraft(".."); err == nil {
		t.Fatal("invalid draft ID allowed path traversal")
	}
}

func TestEC26FailedAtomicWriteLeavesPreviousFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "current.pdf")
	data := testutil.Document(t)
	if err := WriteFile(path, data); err != nil {
		t.Fatal(err)
	}
	failure := errors.New("simulated write failure")
	err := atomicWrite(path, func(writer io.Writer) error {
		_, err := writer.Write([]byte("partial output"))
		return errors.Join(err, failure)
	})
	if !errors.Is(err, failure) {
		t.Fatalf("expected the write error, got %v", err)
	}
	previous, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(previous, data) {
		t.Fatalf("failed write replaced the old file: %v", err)
	}
	testutil.Validate(t, previous)
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatalf("temporary files were left behind: %v, %v", entries, err)
	}
}

func TestEC26BadDraftAndSettingsDoNotEraseGoodData(t *testing.T) {
	store := New(t.TempDir())
	settings, err := store.LoadSettings()
	if err != nil || settings != domain.DefaultPreferences() {
		t.Fatalf("wrong first-run defaults: %+v, %v", settings, err)
	}
	settings.Appearance.Theme = "dark"
	settings.DotGrid = false
	settings.AutosaveMS = 600
	if err := store.SaveSettings(settings); err != nil {
		t.Fatal(err)
	}
	bad := settings
	bad.AutosaveMS = 10
	if err := store.SaveSettings(bad); err == nil {
		t.Fatal("invalid settings were accepted")
	}
	if got, err := store.LoadSettings(); err != nil || got != settings {
		t.Fatalf("invalid settings overwrote good settings: %+v, %v", got, err)
	}
	draft := domain.DocumentState{ID: "GOOD", Title: "Draft", Pages: []domain.PageRef{{ID: "PAGE"}}}
	if err := store.SaveDraft(draft, nil); err != nil {
		t.Fatal(err)
	}
	draft.Pages[0].SourceID = "MISSING"
	if err := store.SaveDraft(draft, nil); err == nil {
		t.Fatal("incomplete draft was saved")
	}
	if got, _, err := store.LoadDraft("GOOD"); err != nil || got.Pages[0].SourceID != "" {
		t.Fatalf("incomplete draft overwrote previous version: %+v, %v", got, err)
	}
	badPath, err := store.draftPath("BROKEN")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(badPath, []byte("damaged archive"), 0600); err != nil {
		t.Fatal(err)
	}
	if got, err := store.ListDrafts(); err != nil || len(got) != 1 || got[0].ID != "GOOD" {
		t.Fatalf("corrupt draft hid healthy drafts: %+v, %v", got, err)
	}
}
