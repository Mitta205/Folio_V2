package pdf

import (
	"bytes"
	"context"
	"fmt"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

func (w *imageWalk) scanForm(stream *types.StreamDict, number int, inherited types.Dict, transform imageMatrix,
	path string, depth int) (*types.IndirectRef, error) {
	if number != 0 {
		w.seen[number] = true
		defer delete(w.seen, number)
	}
	resources, err := w.doc.DereferenceDict(stream.Dict["Resources"])
	if err != nil {
		return nil, err
	}
	if resources == nil {
		resources = inherited
	}
	resources = cloneImageResources(resources)
	matrix, err := w.doc.DereferenceArray(stream.Dict["Matrix"])
	if err != nil {
		return nil, err
	}
	if len(matrix) == 6 {
		var m imageMatrix
		for i, value := range matrix {
			m[i], err = w.doc.DereferenceNumber(value)
			if err != nil {
				return nil, err
			}
		}
		transform = transform.concat(m)
	}
	content, err := stream.DecodeLengthWithLimit(-1, w.doc.Conf.DecodeLimit())
	if err != nil {
		return nil, err
	}
	patched, err := w.scan(string(content), resources, transform, path+"/", depth+1)
	if err != nil || patched == nil {
		return nil, err
	}
	dict := stream.Dict.Clone().(types.Dict)
	dict["Resources"] = resources
	return w.formStream(dict, patched)
}

func (w *imageWalk) formStream(dict types.Dict, content []byte) (*types.IndirectRef, error) {
	stream, err := w.doc.NewStreamDictForBuf(content)
	if err != nil {
		return nil, err
	}
	for _, key := range []string{"Filter", "DecodeParms", "Length", "DL"} {
		delete(dict, key)
	}
	for key, value := range dict {
		stream.Dict[key] = value
	}
	if err := stream.Encode(); err != nil {
		return nil, err
	}
	return w.doc.IndRefForNewObject(*stream)
}

func (w *imageWalk) placeImage(operator string, resources types.Dict, m imageMatrix) error {
	// An image inside a Form must be able to leave that Form's clipping box.
	// Use a unit-sized Form with the original local resources at its new position.
	dict := types.Dict{"Type": types.Name("XObject"), "Subtype": types.Name("Form"),
		"BBox": types.NewIntegerArray(0, 0, 1, 1), "Resources": cloneImageResources(resources)}
	ref, err := w.formStream(dict, []byte("q\n"+operator+"\nQ\n"))
	if err != nil {
		return err
	}
	name, err := w.moved.resource("XObject", *ref)
	if err != nil {
		return err
	}
	w.moved.write("q %.8f %.8f %.8f %.8f %.8f %.8f cm /%s Do Q\n", m[0], m[1], m[2], m[3], m[4], m[5], name)
	return nil
}

func (w *imageWalk) writePage(page types.Dict, content []byte) error {
	var merged bytes.Buffer
	merged.WriteString("q\n")
	merged.Write(content)
	merged.WriteString("\nQ\n")
	merged.Write(w.moved.content.Bytes())
	ref, err := w.moved.stream(merged.Bytes())
	if err != nil {
		return err
	}
	page["Contents"] = *ref
	page["Resources"] = w.moved.resources
	return nil
}

func imagePreviewPDF(ctx context.Context, data []byte, index int, moves []domain.Overlay) ([]byte, error) {
	doc, err := api.ReadValidateAndOptimize(ctx, bytes.NewReader(data), configuration(), nil)
	if err != nil {
		return nil, fmt.Errorf("read source for edited image preview: %w", err)
	}
	if _, err := walkImagePage(ctx, doc, index+1, "", moves); err != nil {
		return nil, fmt.Errorf("apply edited image preview: %w", err)
	}
	var result bytes.Buffer
	if err := api.WriteContext(ctx, doc, &result); err != nil {
		return nil, fmt.Errorf("write edited image preview: %w", err)
	}
	return result.Bytes(), nil
}
