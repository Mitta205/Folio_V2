package app

import (
	"fmt"
	"slices"

	"Folio_V2/internal/domain"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) OpenRouterStatus() (domain.OpenRouterStatus, error) {
	return a.ai.Status()
}

func (a *App) ConnectOpenRouter() (domain.OpenRouterStatus, error) {
	select {
	case <-a.ready:
	case <-a.lifetime.Done():
		return domain.OpenRouterStatus{}, a.lifetime.Err()
	}
	url, err := a.ai.BeginOAuth(a.lifetime)
	if err != nil {
		return domain.OpenRouterStatus{}, err
	}
	runtime.BrowserOpenURL(a.wailsCtx, url)
	return a.ai.Status()
}

func (a *App) DisconnectOpenRouter() (domain.OpenRouterStatus, error) {
	if err := a.ai.Disconnect(); err != nil {
		return domain.OpenRouterStatus{}, err
	}
	return a.ai.Status()
}

func (a *App) OpenRouterModels() ([]domain.AIModel, error) {
	return a.ai.Models(a.lifetime)
}

func (a *App) SetOpenRouterModel(model string) error {
	return a.ai.SetDefaultModel(model)
}

func (a *App) AskAssistant(request domain.AssistantRequest, blocks []domain.AssistantBlock) (domain.AssistantResult, error) {
	return a.ai.Assist(a.lifetime, request, blocks)
}

func (a *App) ApplyAssistantEdits(id, preview string, proposals []domain.AssistantEdit) (*domain.DocumentView, error) {
	if len(proposals) == 0 || len(proposals) > 160 {
		return nil, fmt.Errorf("invalid number of Assistant edits")
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	session, err := a.editSession(id, preview)
	if err != nil {
		return nil, err
	}
	state := session.state
	state.TextEdits = domain.CloneTextBlocks(state.TextEdits)
	pageIndexes := make(map[string]int, len(state.Pages))
	for i, page := range state.Pages {
		pageIndexes[page.ID] = i
	}
	for _, proposal := range proposals {
		page, exists := pageIndexes[proposal.Block.PageID]
		if !exists {
			return nil, fmt.Errorf("the Assistant edit targets a removed page")
		}
		var originals []domain.TextBlock
		if a.text.preview == preview {
			originals = a.text.blocks[page]
		}
		state.TextEdits, err = applyAssistantEdit(state.TextEdits, originals, proposal)
		if err != nil {
			return nil, err
		}
	}
	label := fmt.Sprintf("Applied %d AI edits", len(proposals))
	if len(proposals) == 1 {
		label = "Applied AI edit"
	}
	return commitChange(session, state, label, ""), nil
}

func applyAssistantEdit(edits, originals []domain.TextBlock, proposal domain.AssistantEdit) ([]domain.TextBlock, error) {
	updated := proposal.Block
	match := func(block domain.TextBlock) bool { return block.PageID == updated.PageID && block.ID == updated.ID }
	currentIndex := slices.IndexFunc(edits, match)
	var current domain.TextBlock
	if currentIndex >= 0 {
		current = edits[currentIndex]
	} else if originalIndex := slices.IndexFunc(originals, match); originalIndex >= 0 {
		current = originals[originalIndex]
	}
	if current.ID == "" || current.Text != proposal.Before || current.Text == updated.Text ||
		current.Style != updated.Style || current.Angle != updated.Angle {
		return nil, fmt.Errorf("the text changed after this Assistant proposal. Request a new proposal")
	}
	// Only the new text and the reflowed line extent come from the review.
	current.Text = updated.Text
	if current.Angle == 90 || current.Angle == 270 {
		current.Rect.W = updated.Rect.W
	} else {
		current.Rect.H = updated.Rect.H
	}
	return applyTextBlock(edits, originals, current, "replace")
}

func (a *App) BeginGlyphSynthesis() string {
	return a.ai.BeginGlyphJob(a.lifetime)
}

func (a *App) StopGlyphSynthesis(id string) {
	a.ai.StopGlyphJob(id)
}

func (a *App) SynthesizeGlyphBatch(id string, request domain.GlyphSynthesisRequest, family domain.HybridFontFamily) ([]domain.RetrievedGlyph, error) {
	glyphs, err := a.ai.Synthesize(id, request, family)
	if err == nil {
		runtime.EventsEmit(a.wailsCtx, "folio:glyph-progress:"+id, len(request.Characters))
	}
	return glyphs, err
}
