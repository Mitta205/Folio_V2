package pdf

import (
	"bytes"
	"context"
	"io"
	"os"
	"path/filepath"
	"testing"

	"Folio_V2/internal/pdf/testutil"
)

func TestSourceStoreOwnsItsBytesAndMetadata(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	data := testutil.Document(t)
	expected := bytes.Clone(data)
	pages, err := validatePDF(ctx, "immutable.pdf", data)
	if err != nil {
		t.Fatal(err)
	}
	var store sourceStore
	doc := store.replace(ctx, "immutable.pdf", data, pages)
	opened := store.get(doc.ID)
	clear(data)
	pages[0].WidthPt = 9
	doc.Pages[0].HeightPt = 8

	firstRead, err := io.ReadAll(bytes.NewReader(opened.data))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(firstRead, expected) {
		t.Fatal("modifying input changed stored bytes")
	}
	clear(firstRead)
	if !bytes.Equal(opened.data, expected) || opened.document.Pages[0].WidthPt != 612 ||
		opened.document.Pages[0].HeightPt != 792 {
		t.Fatal("caller altered the stored source")
	}
	replaced := store.replace(ctx, "replacement.pdf", expected, opened.document.Pages)
	if store.get(doc.ID) != nil || opened.ctx.Err() == nil || store.get(replaced.ID) == nil {
		t.Fatal("replacing a source must cancel and retire the previous source")
	}
}

func TestOpenFileKeepsCurrentSourceAfterFailure(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service := NewService(nil)
	dir := t.TempDir()
	path := filepath.Join(dir, "Local Document.PDF")
	if err := os.WriteFile(path, testutil.Document(t), 0600); err != nil {
		t.Fatal(err)
	}

	doc, err := service.OpenFile(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	if doc.Title != "Local Document" || doc.Source.FileName != "Local Document.PDF" || doc.Source.ID == "" {
		t.Fatalf("unexpected document metadata: %+v", doc)
	}

	invalid := filepath.Join(dir, "corrupt.pdf")
	if err := os.WriteFile(invalid, []byte("%PDF-1.7\ntruncated"), 0600); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(dir, "folder.pdf")
	if err := os.Mkdir(folder, 0700); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{invalid, folder, filepath.Join(dir, "missing.pdf"), "invalid.png"} {
		if _, err := service.OpenFile(ctx, path); err == nil {
			t.Fatalf("opened invalid path %q", path)
		}
		if service.sources.get(doc.ID) == nil {
			t.Fatalf("failed open of %q replaced the active source", path)
		}
	}
}
