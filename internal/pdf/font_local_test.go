package pdf

import (
	"context"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"testing"
	"unicode/utf16"

	"golang.org/x/image/font/gofont/gobold"
)

func TestLocalFontDirectories(t *testing.T) {
	if runtime.GOOS != "windows" {
		return
	}
	system, user := t.TempDir(), t.TempDir()
	t.Setenv("WINDIR", system)
	t.Setenv("LOCALAPPDATA", user)
	dirs := localFontDirs()
	if len(dirs) != 2 || dirs[0] != filepath.Join(system, "Fonts") ||
		dirs[1] != filepath.Join(user, "Microsoft", "Windows", "Fonts") {
		t.Fatalf("Windows font directories: %v", dirs)
	}
	for _, dir := range dirs {
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	writeLocalFont(t, filepath.Join(dirs[0], "arial.ttf"), "Arial", "Arial", "Arial", "Regular")
	writeLocalFont(t, filepath.Join(dirs[1], "interstate.OTF"), "Foundry-IBC", "Interstate Black Condensed", "Interstate", "Black Condensed")
	index := scanLocalFonts(context.Background(), localFontDirs())
	for _, name := range []string{"ArialMT", "ABCDE+Interstate-BlackCond", "interstate condensed black"} {
		if index.match(name) == nil {
			t.Errorf("%q did not match in the configured Windows font directories", name)
		}
	}
}

func TestUnixFontDirectoriesIncludeXDGRoutes(t *testing.T) {
	home, data, shared := t.TempDir(), t.TempDir(), t.TempDir()
	t.Setenv("XDG_DATA_HOME", data)
	t.Setenv("XDG_DATA_DIRS", shared)
	dirs := unixFontDirs(home)
	for _, want := range []string{filepath.Join(home, ".fonts"), filepath.Join(home, ".local", "share", "fonts"),
		filepath.Join(data, "fonts"), filepath.Join(shared, "fonts")} {
		if !slices.Contains(dirs, want) {
			t.Errorf("missing font directory %q in %v", want, dirs)
		}
	}
}

func TestLocalFontIndexMatchesOpenTypeNames(t *testing.T) {
	system, user := t.TempDir(), t.TempDir()
	writeLocalFont(t, filepath.Join(system, "egyptienne.ttf"), "EgyptienneFLTStd-Bold", "Slab Display", "Slab Family", "Bold")
	writeLocalFont(t, filepath.Join(user, "interstate.TTF"), "InterstateMono-Black", "Mono Display", "Mono Family", "Black")
	dirs := []string{system, filepath.Join(system, "missing"), user}
	index := scanLocalFonts(context.Background(), dirs)
	if index[localExactPostScript]["egyptiennefltstd-bold"] == nil || index[localPostScript]["interstatemonoblack"] == nil ||
		index[localFullName]["slabdisplay"] == nil || index[localFamilyStyle]["slabfamilybold"] == nil {
		t.Fatalf("OpenType names were not indexed by priority: %+v", index)
	}
	for _, name := range []string{
		"NQPWVD+EgyptienneFLTStd-Bold", "egyptiennefltstd-bold", "EOQAZV+InterstateMono-Blk",
		"WYCDRL+InterstateMono-Black", "Slab_Display", "Slab Family_Bd",
	} {
		if index.match(name) == nil {
			t.Errorf("%q did not match a local face", name)
		}
	}
	if index.match("EgyptienneFLTStd-Italic", "Slab Family Italic") != nil {
		t.Fatal("an installed bold face matched an italic variant")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if scanLocalFonts(ctx, dirs).match("EgyptienneFLTStd-Bold") != nil {
		t.Fatal("canceled scan indexed a font")
	}
}

func TestLocalFontCollectionIndexesTypographicNames(t *testing.T) {
	first := testFontNames("First-PSName", "First Full Name", "First Legacy", "Bold")
	second := testFontWithRecords(map[int]string{
		6: "Foundry-IMB", 4: "Mono Display", 1: "Legacy Mono", 2: "Black",
		16: "Interstate Mono", 17: "Black Condensed",
	})
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "variants.TTc"), testFontCollection(first, second), 0600); err != nil {
		t.Fatal(err)
	}
	index := scanLocalFonts(context.Background(), []string{dir})
	if index[localExactPostScript]["first-psname"] == nil || index[localExactPostScript]["foundry-imb"] == nil ||
		index[localFamilyStyle]["interstatemonoblackcondensed"] == nil {
		t.Fatalf("collection faces were incompletely indexed: %v", index)
	}
	for _, name := range []string{"InterstateMono-BlkCond", "Interstate Mono Condensed Black"} {
		if index.match(name) == nil {
			t.Errorf("typographic name %q did not match", name)
		}
	}
	for _, name := range []string{"Interstate Mono Regular Condensed", "Interstate Mono Black Extended", "Interstate Mono Black"} {
		if index.match(name) != nil {
			t.Errorf("different weight or width %q matched", name)
		}
	}
}

func testFontCollection(fonts ...[]byte) []byte {
	header := 12 + 4*len(fonts)
	data := make([]byte, header)
	copy(data, "ttcf")
	big.PutUint32(data[4:], 0x00010000)
	big.PutUint32(data[8:], uint32(len(fonts)))
	for i, font := range fonts {
		offset := len(data)
		big.PutUint32(data[12+4*i:], uint32(offset))
		data = append(data, font...)
		for table := range int(big.Uint16(font[4:])) {
			entry := data[offset+12+16*table:][:16]
			big.PutUint32(entry[8:], big.Uint32(entry[8:])+uint32(offset))
		}
	}
	return data
}

func writeLocalFont(t *testing.T, path, postScript, full, family, subfamily string) {
	t.Helper()
	if err := os.WriteFile(path, testFontNames(postScript, full, family, subfamily), 0600); err != nil {
		t.Fatal(err)
	}
}

func testFontNames(postScript, full, family, subfamily string) []byte {
	return testFontWithRecords(map[int]string{1: family, 2: subfamily, 4: full, 6: postScript})
}

func testFontWithRecords(names map[int]string) []byte {
	table := appendWords(nil, 0, len(names), 6+12*len(names))
	var stringsData []byte
	for _, id := range slices.Sorted(maps.Keys(names)) {
		words := utf16.Encode([]rune(names[id]))
		table = appendWords(table, 3, 1, 0x409, id, 2*len(words), len(stringsData))
		for _, word := range words {
			stringsData = appendWords(stringsData, int(word))
		}
	}
	tables := fontTables(gobold.TTF)
	tables["name"] = append(table, stringsData...)
	return assembleSFNT("\x00\x01\x00\x00", tables)
}
