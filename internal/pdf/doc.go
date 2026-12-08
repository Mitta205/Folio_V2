// Package pdf owns document validation, in-memory sources, and preview rendering.
package pdf

import (
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
)

func configuration() *model.Configuration {
	return model.NewStatelessConfiguration()
}
