package testutil

import (
	"bytes"
	"context"
	"strings"
	"testing"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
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

func Validate(t testing.TB, data []byte) {
	t.Helper()
	config := model.NewStatelessConfiguration()
	config.ValidationMode = model.ValidationStrict
	if err := api.Validate(context.Background(), bytes.NewReader(data), config, nil); err != nil {
		t.Fatalf("validate generated PDF: %v", err)
	}
}
