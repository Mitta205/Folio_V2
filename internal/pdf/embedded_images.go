package pdf

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"

	"Folio_V2/internal/domain"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/types"
)

type imageMatrix [6]float64

func (m imageMatrix) point(x, y float64) domain.PointPt {
	return domain.PointPt{X: m[0]*x + m[2]*y + m[4], Y: m[1]*x + m[3]*y + m[5]}
}

func (m imageMatrix) concat(n imageMatrix) imageMatrix {
	t := m.point(n[4], n[5])
	return imageMatrix{
		m[0]*n[0] + m[2]*n[1], m[1]*n[0] + m[3]*n[1],
		m[0]*n[2] + m[2]*n[3], m[1]*n[2] + m[3]*n[3], t.X, t.Y,
	}
}

type imageWalk struct {
	context.Context
	doc     *model.Context
	pageID  string
	display imageMatrix
	seen    map[int]bool
	images  []domain.Overlay
	moves   map[string]domain.Overlay
	moved   *exportCanvas
	tokens  int
}

// EmbeddedImages reports each painted image occurrence in displayed page points.
func (s *Service) EmbeddedImages(preview string, pageIDs []string) ([][]domain.Overlay, error) {
	src := s.sources.get(preview)
	if src == nil {
		return nil, context.Canceled
	}
	doc, err := api.ReadValidateAndOptimize(src.ctx, bytes.NewReader(src.data), configuration(), nil)
	if err != nil {
		return nil, fmt.Errorf("read pages for image selection: %w", err)
	}
	if len(pageIDs) != doc.PageCount {
		return nil, fmt.Errorf("image page list has changed")
	}
	pages := make([][]domain.Overlay, len(pageIDs))
	for i, id := range pageIDs {
		pages[i], err = walkImagePage(src.ctx, doc, i+1, id, nil)
		if err != nil {
			return nil, fmt.Errorf("read images on page %d: %w", i+1, err)
		}
	}
	return pages, nil
}

func walkImagePage(ctx context.Context, doc *model.Context, number int, pageID string, edits []domain.Overlay) ([]domain.Overlay, error) {
	page, _, attrs, err := doc.PageDict(ctx, number, false)
	if err != nil {
		return nil, err
	}
	content, err := doc.PageContent(page, number)
	if err != nil && !errors.Is(err, model.ErrNoContent) {
		return nil, err
	}
	resources := cloneImageResources(attrs.Resources)
	w := imageWalk{Context: ctx, doc: doc, pageID: pageID, display: displayMatrix(attrs), seen: map[int]bool{},
		moves: make(map[string]domain.Overlay, len(edits)), moved: &exportCanvas{Context: ctx, doc: doc, resources: resources}}
	for _, edit := range edits {
		w.moves[edit.SourceObject] = edit
	}
	patched, err := w.scan(string(content), resources, imageMatrix{1, 0, 0, 1, 0, 0}, "", 0)
	if err != nil {
		return nil, err
	}
	if len(w.moves) > 0 {
		return nil, fmt.Errorf("an edited image is no longer available")
	}
	if patched != nil {
		return w.images, w.writePage(page, patched)
	}
	return w.images, nil
}

func cloneImageResources(source types.Dict) types.Dict {
	if source == nil {
		return types.NewDict()
	}
	return source.Clone().(types.Dict)
}

type imagePatch struct {
	start, end int
	replace    string
}

func (w *imageWalk) scan(data string, resources types.Dict, transform imageMatrix, parent string, depth int) ([]byte, error) {
	var stack []imageMatrix
	var args []imageToken
	var changes []imagePatch
	ordinal := 0
	for offset := 0; offset < len(data); {
		if err := w.Err(); err != nil {
			return nil, err
		}
		w.tokens++
		if w.tokens > 2_000_000 {
			return nil, fmt.Errorf("PDF page has too many content operations for image editing")
		}
		token, err := nextImageToken(w.Context, data, offset)
		if err != nil {
			return nil, err
		}
		offset = token.end
		switch token.value {
		case "q":
			stack = append(stack, transform)
		case "Q":
			if len(stack) > 0 {
				transform, stack = stack[len(stack)-1], stack[:len(stack)-1]
			}
		case "cm":
			if matrix, ok := imageMatrixFromTokens(args); ok {
				transform = transform.concat(matrix)
			}
		case "BI", "Do":
			ordinal++
			path := parent + strconv.Itoa(ordinal)
			patch, err := w.imageOperator(data, resources, transform, path, depth, token, args)
			if err != nil {
				return nil, err
			}
			offset = patch.end
			if patch.start >= 0 {
				changes = append(changes, patch)
			}
		default:
			if token.value == "operand" || strings.HasPrefix(token.value, "/") || imageNumber(token.value) {
				if len(args) == 6 {
					args = args[:0]
				}
				args = append(args, token)
				continue
			}
		}
		args = args[:0]
	}
	if len(changes) == 0 {
		return nil, nil
	}
	var content bytes.Buffer
	last := 0
	for _, change := range changes {
		content.WriteString(data[last:change.start])
		content.WriteString(change.replace)
		last = change.end
	}
	content.WriteString(data[last:])
	return content.Bytes(), nil
}

func imageNumber(value string) bool {
	return len(value) > 0 && strings.ContainsRune("+-0123456789.", rune(value[0]))
}

func imageMatrixFromTokens(args []imageToken) (imageMatrix, bool) {
	var m imageMatrix
	if len(args) != len(m) {
		return m, false
	}
	for i, token := range args {
		value, err := strconv.ParseFloat(token.value, 64)
		if err != nil || math.IsNaN(value) || math.IsInf(value, 0) {
			return m, false
		}
		m[i] = value
	}
	return m, true
}

func (w *imageWalk) imageOperator(data string, resources types.Dict, transform imageMatrix, path string, depth int,
	token imageToken, args []imageToken) (imagePatch, error) {
	if token.value == "BI" {
		end, err := readInlineImage(w.Context, data, token.end)
		if err != nil {
			return imagePatch{}, err
		}
		return w.recordImage(data, resources, transform, path, token.start, end)
	}
	noChange := imagePatch{start: -1, end: token.end}
	if len(args) == 0 || !strings.HasPrefix(args[len(args)-1].value, "/") {
		return noChange, nil
	}
	operand := args[len(args)-1]
	name, err := types.DecodeName(operand.value[1:])
	if err != nil {
		return noChange, err
	}
	objects, err := w.doc.DereferenceDict(resources["XObject"])
	if err != nil || objects[name] == nil {
		return noChange, err
	}
	ref, _ := objects[name].(types.IndirectRef)
	number := ref.ObjectNumber.Value()
	if depth >= 32 || (number != 0 && w.seen[number]) {
		return noChange, nil
	}
	stream, _, err := w.doc.DereferenceStreamDict(objects[name])
	if err != nil || stream == nil {
		return noChange, err
	}
	subtype := stream.Subtype()
	if subtype == nil {
		return noChange, nil
	}
	switch *subtype {
	case "Image":
		return w.recordImage(data, resources, transform, path, operand.start, token.end)
	case "Form":
		form, err := w.scanForm(stream, number, resources, transform, path, depth)
		if err != nil || form == nil {
			return noChange, err
		}
		canvas := exportCanvas{Context: w.Context, doc: w.doc, resources: resources}
		name, err := canvas.resource("XObject", *form)
		if err != nil {
			return noChange, err
		}
		return imagePatch{operand.start, token.end, "/" + name + " Do"}, nil
	}
	return noChange, nil
}

func (w *imageWalk) recordImage(data string, resources types.Dict, transform imageMatrix, path string, start, end int) (imagePatch, error) {
	points := []domain.PointPt{transform.point(0, 0), transform.point(1, 0), transform.point(1, 1), transform.point(0, 1)}
	for i, point := range points {
		x, y := point.X-w.display[4], point.Y-w.display[5]
		points[i] = domain.PointPt{X: w.display[0]*x + w.display[1]*y, Y: w.display[2]*x + w.display[3]*y}
	}
	minX, minY, maxX, maxY := points[0].X, points[0].Y, points[0].X, points[0].Y
	for _, point := range points[1:] {
		minX, minY, maxX, maxY = min(minX, point.X), min(minY, point.Y), max(maxX, point.X), max(maxY, point.Y)
	}
	if maxX-minX <= 0 || maxY-minY <= 0 || math.IsNaN(maxX-minX) || math.IsNaN(maxY-minY) {
		return imagePatch{start: -1, end: end}, nil
	}
	w.images = append(w.images, domain.Overlay{ID: domain.EmbeddedImageID(w.pageID, path), PageID: w.pageID,
		SourceObject: path, Kind: domain.EmbeddedImage, Rect: domain.RectPt{X: minX, Y: minY, W: maxX - minX, H: maxY - minY}, Points: points})
	edit, changed := w.moves[path]
	if !changed {
		return imagePatch{start: -1, end: end}, nil
	}
	delete(w.moves, path)
	if edit.Hidden {
		return imagePatch{start: start, end: end, replace: "\n"}, nil
	}
	dx, dy := edit.Rect.X-minX, edit.Rect.Y-minY
	transform[4] += w.display[0]*dx + w.display[2]*dy
	transform[5] += w.display[1]*dx + w.display[3]*dy
	return imagePatch{start: start, end: end, replace: "\n"}, w.placeImage(data[start:end], resources, transform)
}

func overlayImages(items []domain.Overlay) []domain.Overlay {
	return slices.DeleteFunc(slices.Clone(items), func(item domain.Overlay) bool { return item.Kind != domain.EmbeddedImage })
}
