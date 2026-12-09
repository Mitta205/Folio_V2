package domain

type OpenRouterStatus struct {
	Source       string `json:"source"`
	CallbackURL  string `json:"callbackUrl"`
	Error        string `json:"error"`
	DefaultModel string `json:"defaultModel"`
}

type AIModel struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	ContextLength int     `json:"contextLength"`
	InputPrice    float64 `json:"inputPrice"`
	OutputPrice   float64 `json:"outputPrice"`
}

type AssistantRequest struct {
	Model  string `json:"model"`
	Mode   string `json:"mode"`
	Prompt string `json:"prompt"`
}

type AssistantBlock struct {
	ID   string `json:"blockId"`
	Page int    `json:"page"`
	Text string `json:"text"`
}

type EditProposal struct {
	BlockID string `json:"blockId"`
	Before  string `json:"before"`
	After   string `json:"after"`
	Reason  string `json:"reason"`
}

type AssistantResult struct {
	Summary string         `json:"summary"`
	Edits   []EditProposal `json:"edits"`
}

type AssistantEdit struct {
	Before string    `json:"before"`
	Block  TextBlock `json:"block"`
}

type GlyphSynthesisRequest struct {
	Model      string    `json:"model"`
	Family     string    `json:"family"`
	Style      FontStyle `json:"style"`
	Characters []string  `json:"characters"`
}
