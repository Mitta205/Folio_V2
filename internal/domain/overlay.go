package domain

import (
	"crypto/rand"
	"slices"
)

const EmbeddedImage = "embedded-image"

type PointPt struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// Overlay geometry is relative to the displayed page. Angle rotates rectangular
// objects within Rect, while freehand paths and lines use absolute page points.
type Overlay struct {
	ID           string    `json:"id"`
	PageID       string    `json:"pageId"`
	Kind         string    `json:"kind"`
	Rect         RectPt    `json:"rect"`
	Angle        int       `json:"angle"`
	Points       []PointPt `json:"points"`
	Color        string    `json:"color"`
	Fill         string    `json:"fill"`
	Width        float64   `json:"width"`
	Opacity      float64   `json:"opacity"`
	Text         string    `json:"text"`
	Author       string    `json:"author"`
	Resolved     bool      `json:"resolved"`
	Asset        string    `json:"asset"`
	SourceObject string    `json:"sourceObject,omitempty"`
	Hidden       bool      `json:"hidden,omitempty"`
}

func EmbeddedImageID(pageID, object string) string { return pageID + "/image/" + object }

type Signature struct {
	ID          string  `json:"id"`
	Image       string  `json:"image"`
	AspectRatio float64 `json:"aspectRatio"`
}

func CloneOverlays(overlays []Overlay) []Overlay {
	cloned := slices.Clone(overlays)
	for i := range cloned {
		cloned[i].Points = slices.Clone(cloned[i].Points)
	}
	return cloned
}

// RemapOverlays carries shapes and notes to the new page sequence. Rotations
// are relative to the previous displayed page, including any source rotation.
func RemapOverlays(state DocumentState, next []PageRef, sizes []PageDescriptor, duplicate string) []Overlay {
	if len(state.Overlays) == 0 {
		return nil
	}
	type pageMove struct {
		size  PageDescriptor
		delta int
	}
	previous := make(map[string]int, len(state.Pages))
	for i, page := range state.Pages {
		previous[page.ID] = i
	}
	moves := make(map[string]pageMove, len(next))
	var copyID string
	for i, page := range next {
		if index, exists := previous[page.ID]; exists {
			moves[page.ID] = pageMove{sizes[index], (page.Rotation - state.Pages[index].Rotation + 360) % 360}
		} else if duplicate != "" && i > 0 && next[i-1].ID == duplicate {
			copyID = page.ID
		}
	}
	result := make([]Overlay, 0, len(state.Overlays))
	for _, overlay := range CloneOverlays(state.Overlays) {
		move, exists := moves[overlay.PageID]
		if !exists {
			continue
		}
		overlay = rotateOverlay(overlay, move.size, move.delta)
		result = append(result, overlay)
		if overlay.PageID == duplicate && copyID != "" {
			overlay.ID = rand.Text()
			overlay.PageID = copyID
			if overlay.Kind == EmbeddedImage {
				overlay.ID = EmbeddedImageID(copyID, overlay.SourceObject)
			}
			overlay.Points = slices.Clone(overlay.Points)
			result = append(result, overlay)
		}
	}
	return result
}

func rotateOverlay(overlay Overlay, size PageDescriptor, delta int) Overlay {
	if delta == 0 {
		return overlay
	}
	rotate := func(p PointPt) PointPt {
		switch delta {
		case 90:
			return PointPt{size.HeightPt - p.Y, p.X}
		case 180:
			return PointPt{size.WidthPt - p.X, size.HeightPt - p.Y}
		default:
			return PointPt{p.Y, size.WidthPt - p.X}
		}
	}
	r := overlay.Rect
	if overlay.Kind == "note" {
		anchor := rotate(PointPt{r.X, r.Y})
		overlay.Rect.X, overlay.Rect.Y = anchor.X, anchor.Y
		return overlay
	}
	a, b := rotate(PointPt{r.X, r.Y}), rotate(PointPt{r.X + r.W, r.Y + r.H})
	overlay.Rect = RectPt{min(a.X, b.X), min(a.Y, b.Y), max(a.X, b.X) - min(a.X, b.X), max(a.Y, b.Y) - min(a.Y, b.Y)}
	if len(overlay.Points) == 0 {
		overlay.Angle = (overlay.Angle + delta) % 360
	}
	for i := range overlay.Points {
		overlay.Points[i] = rotate(overlay.Points[i])
	}
	return overlay
}
