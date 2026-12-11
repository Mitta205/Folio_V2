package pdf

import (
	"bytes"
	"context"
	"testing"

	"Folio_V2/internal/pdf/testutil"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
	"golang.org/x/image/font/gofont/goregular"
)

func TestEC27FontNamesAndSFNTRecords(t *testing.T) {
	if got := stripFontSubset("IMVDDN+InterstateLightCondensed"); got != "InterstateLightCondensed" {
		t.Fatalf("subset font name is %q", got)
	}
	for _, name := range []string{"ABCDEF+MeridianBrand-BoldItalic-Identity-H", "ABCDEF+MeridianBrand-Regular-WinAnsi"} {
		if got := fontFamily(name); got != "MeridianBrand" {
			t.Fatalf("family of %q is %q", name, got)
		}
	}
	names := fontNames(fontTables(goregular.TTF)["name"])
	if names[1] != "Go" || names[2] != "Regular" || names[4] == "" || names[6] == "" {
		t.Fatalf("wrong SFNT names: %v", names)
	}
	mac := appendWords(nil, 0, 1, 18, 1, 0, 0, 16, 1, 0)
	if got := fontNames(append(mac, 0x8e))[16]; got != "é" {
		t.Fatalf("MacRoman name decoded as %q", got)
	}
}

func TestEC27InheritedAndCyclicFontResources(t *testing.T) {
	ctx := context.Background()
	doc, err := api.ReadContext(ctx, bytes.NewReader(testutil.Document(t)), configuration())
	if err != nil {
		t.Fatal(err)
	}
	program := &exportCanvas{Context: ctx, doc: doc}
	embedded, err := program.stream(goregular.TTF)
	if err != nil {
		t.Fatal(err)
	}
	descendant := types.Dict{"FontDescriptor": types.Dict{"FontFile2": *embedded}}
	font := types.Dict{"Type": types.Name("Font"), "Subtype": types.Name("Type0"),
		"BaseFont": types.Name("ABCDEF+CIDFont+F1"), "DescendantFonts": types.Array{descendant}}
	form, err := doc.NewStreamDictForBuf(nil)
	if err != nil {
		t.Fatal(err)
	}
	form.InsertName("Subtype", "Form")
	ref, err := doc.IndRefForNewObject(*form)
	if err != nil {
		t.Fatal(err)
	}
	form.Dict["Resources"] = types.Dict{
		"Font": types.Dict{"TT0": font}, "XObject": types.Dict{"Self": *ref},
	}
	walk := fontWalk{ctx: ctx, doc: doc, nodes: map[int]bool{}, fonts: map[int]bool{}}
	walk.resources(types.Dict{"XObject": types.Dict{"Nested": *ref}}, 0)
	if len(walk.found) != 1 || walk.found[0].family != "Go" || walk.found[0].raw != "ABCDEF+CIDFont+F1" {
		t.Fatalf("font audit did not resolve one embedded Go face: %+v", walk.found)
	}
	entries, err := InspectFonts(ctx, testutil.Document(t), nil, map[string]int{"Helvetica": 2})
	if err != nil || len(entries) != 1 || entries[0].Family != "Helvetica" || entries[0].Blocks != 2 || entries[0].Status != "Standard 14" {
		t.Fatalf("audit from PDF page resources: %+v, %v", entries, err)
	}
}
