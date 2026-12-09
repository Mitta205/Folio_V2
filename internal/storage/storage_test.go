package storage

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/png"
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
	}, Overlays: []domain.Overlay{
		{ID: "PEN", PageID: "PAGEA", Kind: "pen", Points: []domain.PointPt{{X: 10, Y: 14}, {X: 20, Y: 30}}},
		{ID: "NOTE", PageID: "PAGEB", Kind: "note", Text: "Review this page", Resolved: true},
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

func TestSavedSignaturesAreReusableAndIndividuallyDeletable(t *testing.T) {
	root := t.TempDir()
	store := New(root)
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewNRGBA(image.Rect(0, 0, 60, 30))); err != nil {
		t.Fatal(err)
	}
	data := "data:image/png;base64," + base64.StdEncoding.EncodeToString(buffer.Bytes())
	first, err := store.SaveSignature(data)
	if err != nil || first.AspectRatio != 2 || first.Image != data {
		t.Fatalf("signature dimensions or data were lost: %+v, %v", first, err)
	}
	second, err := store.SaveSignature(data)
	if err != nil || first.ID == second.ID {
		t.Fatalf("second signature was not saved separately: %+v, %v", second, err)
	}
	if _, err := store.SaveSignature("data:image/png;base64,YmFk"); err == nil {
		t.Fatal("damaged signature was accepted")
	}
	store = New(root)
	if list, err := store.ListSignatures(); err != nil || len(list) != 2 {
		t.Fatalf("saved signatures were not restored: %+v, %v", list, err)
	}
	if err := store.DeleteSignature(first.ID); err != nil {
		t.Fatal(err)
	}
	if list, err := store.ListSignatures(); err != nil || len(list) != 1 || list[0] != second {
		t.Fatalf("deleting one signature changed the other: %+v, %v", list, err)
	}
}

func TestLegacyPreferencesUseDefaultReviewerName(t *testing.T) {
	path := t.TempDir()
	data, err := json.Marshal(domain.DefaultPreferences())
	if err != nil {
		t.Fatal(err)
	}
	data = bytes.Replace(data, []byte(`,"reviewerName":"Reviewer"`), nil, 1)
	if err := WriteFile(filepath.Join(path, "settings.json"), data); err != nil {
		t.Fatal(err)
	}
	store := New(path)
	settings, err := store.LoadSettings()
	if err != nil || settings.ReviewerName != "Reviewer" {
		t.Fatalf("legacy settings lost the default reviewer: %+v, %v", settings, err)
	}
	settings.ReviewerName = "Folio Reviewer"
	if err := store.SaveSettings(settings); err != nil {
		t.Fatal(err)
	}
	if loaded, err := store.LoadSettings(); err != nil || loaded != settings {
		t.Fatalf("reviewer preference was not preserved: %+v, %v", loaded, err)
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

func TestFontLibrarySavesAndReplacesFamilyAtomically(t *testing.T) {
	store := New(t.TempDir())
	regular := domain.FontAsset{StudioFont: domain.StudioFont{
		Family: "Folio fixture", Style: domain.FontRegular, Format: "otf", Aliases: []string{"TT0"},
	}, Data: []byte("first")}
	italic := domain.FontAsset{StudioFont: domain.StudioFont{
		Family: regular.Family, Style: domain.FontItalic, Format: "otf",
	}, Data: []byte("italic")}
	stored, err := store.SaveFonts([]domain.FontAsset{regular, italic})
	if err != nil || len(stored) != 2 || stored[0].ID == stored[1].ID {
		t.Fatalf("save family: %+v, %v", stored, err)
	}
	regular.Data = []byte("replaced")
	regular.Aliases = []string{"TT1"}
	replaced, err := store.SaveFonts([]domain.FontAsset{regular})
	if err != nil || replaced[0].ID != stored[0].ID || len(replaced[0].Aliases) != 2 {
		t.Fatalf("replace face: %+v, %v", replaced, err)
	}
	invalid := italic
	invalid.Family = "Different family"
	if _, err := store.SaveFonts([]domain.FontAsset{italic, invalid}); err == nil {
		t.Fatal("mixed families were saved")
	}
	loaded, err := store.LoadFonts()
	if err != nil || len(loaded) != 2 || !bytes.Equal(loaded[0].Data, regular.Data) {
		t.Fatalf("reload family: %+v, %v", loaded, err)
	}
	if err := store.RemoveFont(stored[0].ID); err != nil {
		t.Fatal(err)
	}
	loaded, err = store.LoadFonts()
	if err != nil || len(loaded) != 1 || loaded[0].ID != stored[1].ID {
		t.Fatalf("removing one face damaged the rest of the family: %+v, %v", loaded, err)
	}
}

func TestEC26BadDraftAndSettingsDoNotEraseGoodData(t *testing.T) {
	store := New(t.TempDir())
	settings, err := store.LoadSettings()
	if err != nil || settings != domain.DefaultPreferences() {
		t.Fatalf("wrong first-run defaults: %+v, %v", settings, err)
	}
	settings.Appearance.Theme = "dark"
	settings.Language = "nl"
	settings.DotGrid = false
	settings.AutosaveMS = 600
	if err := store.SaveSettings(settings); err != nil {
		t.Fatal(err)
	}
	bad := settings
	bad.Language = "unsupported"
	if err := store.SaveSettings(bad); err == nil {
		t.Fatal("unsupported interface language was accepted")
	}
	bad = settings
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

func TestSettingsLoadEnglishForOlderPreferences(t *testing.T) {
	store := New(t.TempDir())
	path, err := store.path("settings.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := WriteFile(path, []byte(`{"appearance":{"theme":"warm"}}`)); err != nil {
		t.Fatal(err)
	}
	settings, err := store.LoadSettings()
	if err != nil || settings.Language != "en" || settings.Appearance.Theme != "warm" {
		t.Fatalf("older preferences did not retain their values and default to English: %+v, %v", settings, err)
	}
}
