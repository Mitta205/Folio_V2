package app

import (
	"fmt"
	"slices"

	"Folio_V2/internal/domain"
)

func (a *App) EmbeddedImages(id, preview string) ([][]domain.Overlay, error) {
	a.mu.Lock()
	session, err := a.editSession(id, preview)
	if err != nil {
		a.mu.Unlock()
		return nil, err
	}
	if session.imagePreview == preview {
		a.mu.Unlock()
		return session.images, nil
	}
	pages := make([]string, len(session.state.Pages))
	for i, page := range session.state.Pages {
		pages[i] = page.ID
	}
	a.mu.Unlock()
	images, err := a.pdf.EmbeddedImages(preview, pages)
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err = a.editSession(id, preview)
	if err != nil {
		return nil, err
	}
	session.imagePreview, session.images = preview, images
	return images, nil
}

func (d *documentSession) sourceImage(id string) (domain.Overlay, bool) {
	if d.imagePreview == d.preview.ID {
		for _, page := range d.images {
			if i := slices.IndexFunc(page, func(item domain.Overlay) bool { return item.ID == id }); i >= 0 {
				return page[i], true
			}
		}
	}
	return domain.Overlay{}, false
}

func (d *documentSession) moveImage(items []domain.Overlay, update domain.Overlay, action string) ([]domain.Overlay, error) {
	image, ok := d.sourceImage(update.ID)
	if !ok || action != "move" || !finiteOverlayNumber(update.Rect.X) || !finiteOverlayNumber(update.Rect.Y) {
		return nil, fmt.Errorf("invalid embedded image move")
	}
	dx, dy := update.Rect.X-image.Rect.X, update.Rect.Y-image.Rect.Y
	image.Rect.X, image.Rect.Y = update.Rect.X, update.Rect.Y
	image.Points = slices.Clone(image.Points)
	for i := range image.Points {
		image.Points[i].X += dx
		image.Points[i].Y += dy
	}
	return setImageEdit(items, image), nil
}

func (d *documentSession) removeObjects(items []domain.Overlay, ids []string) []domain.Overlay {
	items = slices.DeleteFunc(items, func(item domain.Overlay) bool {
		return item.Kind != domain.EmbeddedImage && slices.Contains(ids, item.ID)
	})
	for _, id := range ids {
		if image, ok := d.sourceImage(id); ok {
			image.Hidden = true
			items = setImageEdit(items, image)
		}
	}
	return items
}

func setImageEdit(items []domain.Overlay, image domain.Overlay) []domain.Overlay {
	index := slices.IndexFunc(items, func(previous domain.Overlay) bool { return previous.ID == image.ID })
	if index < 0 {
		return append(items, image)
	}
	items[index] = image
	return items
}
