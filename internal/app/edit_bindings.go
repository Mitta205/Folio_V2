package app

import (
	"fmt"
	"math"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
)

type textResources struct {
	preview string
	blocks  map[int][]domain.TextBlock
	sampler pdf.ColorSampler
}

func (a *App) TextPage(id, preview string, index int) ([]domain.TextBlock, error) {
	a.mu.Lock()
	session, err := a.editSession(id, preview)
	if err != nil {
		a.mu.Unlock()
		return nil, err
	}
	if index < 0 || index >= len(session.state.Pages) {
		a.mu.Unlock()
		return nil, fmt.Errorf("invalid text page")
	}
	page := session.state.Pages[index]
	if a.text.preview != preview {
		a.text.preview, a.text.blocks = preview, make(map[int][]domain.TextBlock)
	}
	if blocks, ready := a.text.blocks[index]; ready {
		a.mu.Unlock()
		return blocks, nil
	}
	a.mu.Unlock()

	blocks := []domain.TextBlock{}
	if page.SourceID != "" {
		blocks, err = a.pdf.ExtractPageText(preview, index, page.ID, &a.text.sampler)
		if err != nil {
			return nil, err
		}
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if _, err := a.editSession(id, preview); err != nil {
		return nil, err
	}
	a.text.blocks[index] = blocks
	return blocks, nil
}

func (a *App) PickTextColor(preview string, index int, x, y float64) (string, error) {
	return a.pdf.SamplePageColor(&a.text.sampler, preview, index, x, y)
}

func (a *App) editSession(id, preview string) (*documentSession, error) {
	session, err := a.session(id)
	if err != nil {
		return nil, err
	}
	if session.preview.ID != preview {
		return nil, fmt.Errorf("the edited page has changed")
	}
	return session, nil
}

func (a *App) ApplyText(id, preview, action string, blocks []domain.TextBlock) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.editSession(id, preview)
	if err != nil {
		return nil, err
	}
	label, err := textActionLabel(action)
	if err != nil {
		return nil, err
	}
	state := session.state
	state.TextEdits = domain.CloneTextBlocks(state.TextEdits)
	pageIndexes := make(map[string]int, len(state.Pages))
	for i, page := range state.Pages {
		pageIndexes[page.ID] = i
	}
	for _, block := range blocks {
		page, exists := pageIndexes[block.PageID]
		if !exists {
			return nil, fmt.Errorf("the text page is no longer available")
		}
		var originals []domain.TextBlock
		if a.text.preview == preview {
			originals = a.text.blocks[page]
		}
		state.TextEdits, err = applyTextBlock(state.TextEdits, originals, block, action)
		if err != nil {
			return nil, err
		}
	}
	if slices.EqualFunc(state.TextEdits, session.state.TextEdits, sameTextBlock) {
		return session.view(), nil
	}
	return commitChange(session, state, label, ""), nil
}

func textActionLabel(action string) (string, error) {
	switch action {
	case "add":
		return "Added text box", nil
	case "duplicate":
		return "Duplicated text", nil
	case "edit":
		return "Edited text", nil
	case "style":
		return "Styled text", nil
	case "move":
		return "Moved text", nil
	case "resize":
		return "Resized text", nil
	case "rotate":
		return "Rotated text", nil
	case "revert":
		return "Reverted text block", nil
	case "clear":
		return "Cleared original text", nil
	case "delete":
		return "Deleted text", nil
	case "replace":
		return "Replaced text", nil
	case "replace-all":
		return "Replaced all matches", nil
	default:
		return "", fmt.Errorf("unknown text action %q", action)
	}
}

func applyTextBlock(edits, originals []domain.TextBlock, block domain.TextBlock, action string) ([]domain.TextBlock, error) {
	index := slices.IndexFunc(edits, func(edit domain.TextBlock) bool { return edit.PageID == block.PageID && edit.ID == block.ID })
	original := slices.IndexFunc(originals, func(base domain.TextBlock) bool { return base.ID == block.ID })
	if action == "add" || action == "duplicate" {
		if index >= 0 || original >= 0 || !strings.HasPrefix(block.ID, "added-") {
			return nil, fmt.Errorf("invalid new text block")
		}
		block.IsOriginal = false
		block.OriginalLineRects = nil
		return appendTextEdit(edits, block, -1)
	}
	if index < 0 && original < 0 {
		return nil, fmt.Errorf("the text block is no longer available")
	}
	if action == "revert" || action == "delete" {
		if index >= 0 && ((action == "revert") == edits[index].IsOriginal) {
			edits = slices.Delete(edits, index, index+1)
		}
		return edits, nil
	}
	var base domain.TextBlock
	if index >= 0 {
		base = edits[index]
	}
	if original >= 0 {
		base = originals[original]
	}
	if action == "clear" {
		if !base.IsOriginal {
			return nil, fmt.Errorf("only original text can be cleared")
		}
		block = base
		if index >= 0 {
			block = edits[index]
		}
		block.Text = ""
	}
	block.IsOriginal = base.IsOriginal
	block.OriginalLineRects = slices.Clone(base.OriginalLineRects)
	block.Background = base.Background
	if action != "rotate" {
		block.Angle = base.Angle
		if index >= 0 {
			block.Angle = edits[index].Angle
		}
	}
	if original >= 0 && sameTextBlock(block, base) {
		if index >= 0 {
			edits = slices.Delete(edits, index, index+1)
		}
		return edits, nil
	}
	return appendTextEdit(edits, block, index)
}

func sameTextBlock(a, b domain.TextBlock) bool {
	a.IsModified, b.IsModified = false, false
	return reflect.DeepEqual(a, b)
}

func appendTextEdit(edits []domain.TextBlock, block domain.TextBlock, index int) ([]domain.TextBlock, error) {
	if !validTextBlock(block) {
		return nil, fmt.Errorf("invalid text formatting or dimensions")
	}
	block.IsModified = true
	if index >= 0 {
		edits[index] = block
		return edits, nil
	}
	return append(edits, block), nil
}

func validTextBlock(block domain.TextBlock) bool {
	if block.Angle < 0 || block.Angle >= 360 || block.Angle%90 != 0 {
		return false
	}
	s, r := block.Style, block.Rect
	for _, n := range []float64{r.X, r.Y, r.W, r.H, s.FontSize, s.LineHeight, s.LetterSpacing, s.OpticalStroke, block.BorderWidth} {
		if math.IsNaN(n) || math.IsInf(n, 0) {
			return false
		}
	}
	if r.W <= 0 || r.H <= 0 || s.FontSize <= 0 || s.LineHeight <= 0 ||
		s.LetterSpacing < -1 || s.LetterSpacing > 6 || s.OpticalStroke < 0 || s.OpticalStroke > 1.5 {
		return false
	}
	if s.Alignment != "left" && s.Alignment != "center" && s.Alignment != "right" && s.Alignment != "justify" {
		return false
	}
	if block.BackgroundMode != domain.BgAuto && block.BackgroundMode != domain.BgNone && block.BackgroundMode != domain.BgCustom {
		return false
	}
	return validTextColor(s.Ink) && (block.BackgroundMode != domain.BgCustom || validTextColor(block.BackgroundCustom)) &&
		block.BorderWidth >= 0 && block.BorderWidth <= 24 &&
		(block.BorderWidth == 0 && block.BorderColor == "" || validTextColor(block.BorderColor))
}

func validTextColor(value string) bool {
	if len(value) != 7 || value[0] != '#' {
		return false
	}
	_, err := strconv.ParseUint(value[1:], 16, 24)
	return err == nil
}

func (a *App) ListSignatures() ([]domain.Signature, error) {
	return a.store.ListSignatures()
}

func (a *App) SaveSignature(image string) (domain.Signature, error) {
	return a.store.SaveSignature(image)
}

func (a *App) DeleteSignature(id string) error {
	return a.store.DeleteSignature(id)
}

func (a *App) ApplyOverlays(id, preview, action string, updates []domain.Overlay, removed []string) (*domain.DocumentView, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.editSession(id, preview)
	if err != nil {
		return nil, err
	}
	labels := map[string]string{"add": "Added annotation", "style": "Styled annotation", "move": "Moved annotation",
		"resize": "Resized annotation", "note": "Edited note", "delete": "Deleted annotation", "erase": "Erased annotations"}
	label, ok := labels[action]
	if !ok {
		return nil, fmt.Errorf("unknown annotation action %q", action)
	}
	state := session.state
	state.Overlays = domain.CloneOverlays(state.Overlays)
	for _, overlay := range updates {
		if overlay.Kind == domain.EmbeddedImage {
			state.Overlays, err = session.moveImage(state.Overlays, overlay, action)
			if err != nil {
				return nil, err
			}
			continue
		}
		if !slices.ContainsFunc(state.Pages, func(page domain.PageRef) bool { return page.ID == overlay.PageID }) || !validOverlay(overlay) {
			return nil, fmt.Errorf("invalid annotation or page")
		}
		index := slices.IndexFunc(state.Overlays, func(previous domain.Overlay) bool { return previous.ID == overlay.ID })
		if index < 0 && action == "add" {
			state.Overlays = append(state.Overlays, overlay)
		} else if index >= 0 && state.Overlays[index].PageID == overlay.PageID && state.Overlays[index].Kind == overlay.Kind {
			state.Overlays[index] = overlay
		} else {
			return nil, fmt.Errorf("the annotation is no longer available")
		}
	}
	state.Overlays = session.removeObjects(state.Overlays, removed)
	if reflect.DeepEqual(state.Overlays, session.state.Overlays) {
		return session.view(), nil
	}
	return commitChange(session, state, label, ""), nil
}

func validOverlay(o domain.Overlay) bool {
	if o.ID == "" || len(o.ID) > 512 || o.Angle < 0 || o.Angle >= 360 || o.Angle%90 != 0 ||
		!validTextColor(o.Color) || (o.Fill != "" && !validTextColor(o.Fill)) ||
		o.Width < 0.1 || o.Width > 48 || o.Opacity < 0 || o.Opacity > 1 ||
		o.Rect.W <= 0 || o.Rect.H <= 0 || len(o.Text) > 16000 || len(o.Author) > 256 || len(o.Points) > 32000 {
		return false
	}
	for _, n := range []float64{o.Rect.X, o.Rect.Y, o.Rect.W, o.Rect.H, o.Width, o.Opacity} {
		if !finiteOverlayNumber(n) {
			return false
		}
	}
	for _, p := range o.Points {
		if !finiteOverlayNumber(p.X) || !finiteOverlayNumber(p.Y) {
			return false
		}
	}
	switch o.Kind {
	case "image", "signature":
		return len(o.Asset) <= 24<<20 && (strings.HasPrefix(o.Asset, "data:image/png;base64,") ||
			strings.HasPrefix(o.Asset, "data:image/jpeg;base64,") || strings.HasPrefix(o.Asset, "data:image/webp;base64,"))
	case "pen", "marker", "pencil", "freehand":
		return len(o.Points) >= 1 && o.Asset == ""
	case "line", "arrow":
		return len(o.Points) == 2 && o.Asset == ""
	case "highlight", "underline", "strike", "note", "rectangle", "rounded", "ellipse", "triangle":
		return len(o.Points) == 0 && o.Asset == ""
	}
	return false
}

func finiteOverlayNumber(n float64) bool {
	return !math.IsNaN(n) && math.Abs(n) <= 1e6
}
