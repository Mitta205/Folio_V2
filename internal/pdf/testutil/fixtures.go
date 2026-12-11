package testutil

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

// Document builds a Letter page with known colored content and a cropped page.
func Document(t testing.TB) []byte {
	t.Helper()
	const layout = `{
	  "paper": "Letter",
	  "pages": {
	    "1": {"content": {
	      "box": [{"pos": [30, 600], "width": 120, "height": 80, "fillCol": "#CC2200"}],
	      "text": [{"value": "Folio fixture", "pos": [20, 200], "font": {"name": "Helvetica", "size": 20}}]
	    }},
	    "2": {"crop": "[20 30 380 730]", "content": {
	      "text": [{"value": "Second page", "pos": [20, 200], "font": {"name": "Helvetica", "size": 20}}]
	    }}
	  }
	}`
	var output bytes.Buffer
	if err := api.Create(context.Background(), nil, strings.NewReader(layout), &output, model.NewStatelessConfiguration()); err != nil {
		t.Fatalf("create fixture: %v", err)
	}
	Validate(t, output.Bytes())
	return output.Bytes()
}

func Images(t testing.TB) []byte {
	t.Helper()
	ctx := context.Background()
	doc, err := api.ReadValidateAndOptimize(ctx, bytes.NewReader(Document(t)), model.NewStatelessConfiguration(), nil)
	if err != nil {
		t.Fatal(err)
	}
	pixel := image.NewNRGBA(image.Rect(0, 0, 2, 2))
	for x := 0; x < 2; x++ {
		for y := 0; y < 2; y++ {
			pixel.SetNRGBA(x, y, color.NRGBA{R: 12, G: 220, B: 44, A: 255})
		}
	}
	var bitmap bytes.Buffer
	if err := png.Encode(&bitmap, pixel); err != nil {
		t.Fatal(err)
	}
	img, _, _, err := model.CreateImageResource(doc.XRefTable, bytes.NewReader(bitmap.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	form := imageStream(t, doc, types.Dict{
		"Type": types.Name("XObject"), "Subtype": types.Name("Form"), "BBox": types.NewIntegerArray(0, 0, 40, 30),
		"Matrix":    types.NewIntegerArray(1, 0, 0, 1, 12, 8),
		"Resources": types.Dict{"XObject": types.Dict{"Image": *img}},
	}, "q 40 0 0 30 0 0 cm /Im#61ge Do Q\n")
	page, _, attrs, err := doc.PageDict(ctx, 2, false)
	if err != nil {
		t.Fatal(err)
	}
	content, err := doc.PageContent(page, 2)
	if err != nil {
		t.Fatal(err)
	}
	page["Resources"] = attrs.Resources.Clone().(types.Dict)
	page["Resources"].(types.Dict)["XObject"] = types.Dict{"Image": *img, "Form": *form}
	const images = "\nq 50 0 0 35 100 400 cm /Image Do Q\n" +
		"q 1 0 0 1 180 400 cm /Form Do Q\nq 1 0 0 1 230 400 cm /Form Do Q\n" +
		"q 20 0 0 20 300 400 cm BI /W 1 /H 1 /BPC 8 /CS /RGB ID \x00\xff\x00 EI Q\n"
	page["Contents"] = *imageStream(t, doc, nil, string(content)+images)
	var output bytes.Buffer
	if err := api.WriteContext(ctx, doc, &output); err != nil {
		t.Fatal(err)
	}
	Validate(t, output.Bytes())
	return output.Bytes()
}

func imageStream(t testing.TB, doc *model.Context, entries types.Dict, content string) *types.IndirectRef {
	t.Helper()
	stream, err := doc.NewStreamDictForBuf([]byte(content))
	if err != nil {
		t.Fatal(err)
	}
	for key, value := range entries {
		stream.Dict[key] = value
	}
	if err := stream.Encode(); err != nil {
		t.Fatal(err)
	}
	ref, err := doc.IndRefForNewObject(*stream)
	if err != nil {
		t.Fatal(err)
	}
	return ref
}

func Validate(t testing.TB, data []byte) {
	t.Helper()
	config := model.NewStatelessConfiguration()
	config.ValidationMode = model.ValidationStrict
	if err := api.Validate(context.Background(), bytes.NewReader(data), config, nil); err != nil {
		t.Fatalf("validate generated PDF: %v", err)
	}
}
