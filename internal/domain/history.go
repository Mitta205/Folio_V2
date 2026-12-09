package domain

// PageRef identifies one occurrence of an original page. An empty source denotes a blank Letter page.
type PageRef struct {
	ID       string `json:"id"`
	SourceID string `json:"sourceId"`
	Index    int    `json:"index"`
	Rotation int    `json:"rotation"`
}

type DocumentState struct {
	ID        string      `json:"id"`
	Title     string      `json:"title"`
	Pages     []PageRef   `json:"pages"`
	EditCount int         `json:"editCount"`
	TextEdits []TextBlock `json:"textEdits,omitempty"`
	Overlays  []Overlay   `json:"overlays,omitempty"`
}

type HistoryEntry struct {
	Label  string `json:"label"`
	Detail string `json:"detail"`
	TimeMS int64  `json:"timeMs"`
}

type HistoryState struct {
	Entries []HistoryEntry `json:"entries"`
	Index   int            `json:"index"`
}

type DocumentView struct {
	ID        string         `json:"id"`
	Preview   StudioDocument `json:"preview"`
	PageIDs   []string       `json:"pageIds"`
	History   HistoryState   `json:"history"`
	Dirty     bool           `json:"dirty"`
	TextEdits []TextBlock    `json:"textEdits"`
	Overlays  []Overlay      `json:"overlays"`
}
