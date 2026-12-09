package history

import (
	"fmt"
	"slices"
	"time"

	"Folio_V2/internal/domain"
)

type snapshot struct {
	state domain.DocumentState
	entry domain.HistoryEntry
}

// Manager is owned by a document session. Its caller serializes access.
type Manager struct {
	steps []snapshot
	index int
	limit int
}

func New(state domain.DocumentState, label string, limit int) *Manager {
	return &Manager{steps: []snapshot{take(state, label, "")}, limit: max(1, limit)}
}

func clone(state domain.DocumentState) domain.DocumentState {
	state.Pages = slices.Clone(state.Pages)
	state.TextEdits = domain.CloneTextBlocks(state.TextEdits)
	state.Overlays = domain.CloneOverlays(state.Overlays)
	return state
}

func take(state domain.DocumentState, label, detail string) snapshot {
	return snapshot{
		state: clone(state),
		entry: domain.HistoryEntry{Label: label, Detail: detail, TimeMS: time.Now().UnixMilli()},
	}
}

func (m *Manager) Record(state domain.DocumentState, label, detail string) {
	clear(m.steps[m.index+1:])
	m.steps = append(m.steps[:m.index+1], take(state, label, detail))
	m.index++
	m.trim()
}

func (m *Manager) SetLimit(limit int) {
	m.limit = max(1, limit)
	m.trim()
}

func (m *Manager) trim() {
	remove := min(m.index, max(0, len(m.steps)-m.limit))
	m.steps = slices.Delete(m.steps, 0, remove)
	m.index -= remove
	if len(m.steps) > m.limit {
		m.steps = slices.Delete(m.steps, m.limit, len(m.steps))
	}
}

func (m *Manager) At(index int) (domain.DocumentState, error) {
	if index < 0 || index >= len(m.steps) {
		return domain.DocumentState{}, fmt.Errorf("history step %d is unavailable", index+1)
	}
	return clone(m.steps[index].state), nil
}

func (m *Manager) Move(index int) {
	m.index = index
}

func (m *Manager) Timeline() domain.HistoryState {
	entries := make([]domain.HistoryEntry, len(m.steps))
	for i, step := range m.steps {
		entries[i] = step.entry
	}
	return domain.HistoryState{Entries: entries, Index: m.index}
}

func (m *Manager) UsesSource(id string) bool {
	for _, step := range m.steps {
		for _, page := range step.state.Pages {
			if page.SourceID == id {
				return true
			}
		}
	}
	return false
}
