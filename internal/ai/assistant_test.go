package ai

import (
	"net/http"
	"strings"
	"testing"

	"Folio_V2/internal/domain"
)

func TestAssistantAutomaticIntent(t *testing.T) {
	tests := []struct {
		name, prompt, response, summary string
		wantEdits                       int
		wantError                       bool
	}{
		{
			name: "answer ignores unexpected edits", prompt: "What does this say?",
			response: `{"intent":"ask","answer":"The deadline is Friday.","edits":[{"blockId":"first","after":"Monday"}]}`,
			summary:  "The deadline is Friday.",
		},
		{
			name: "edit phrased as a question", prompt: "Could you change Friday to Monday?",
			response:  `{"intent":"edit","edits":[{"blockId":"first","after":"The deadline is Monday."},{"blockId":"missing","after":"Ignore"}]}`,
			wantEdits: 1,
		},
		{
			name: "invalid intent", prompt: "Could you revise this?",
			response: `{"edits":[{"blockId":"first","after":"Monday"}]}`, wantError: true,
		},
		{
			name: "empty answer", prompt: "Why Friday?",
			response: `{"intent":"ask","answer":" "}`, wantError: true,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service := mockService(t, func(w http.ResponseWriter, r *http.Request) {
				request := chatRequest(t, r, "vendor/model")
				if !strings.Contains(request.Messages[0].Content, "Decide whether") ||
					!strings.Contains(request.Messages[1].Content, test.prompt) {
					t.Errorf("missing automatic intent instructions or user prompt: %+v", request.Messages)
				}
				writeJSON(t, w, map[string]any{"choices": []any{map[string]any{
					"message": message{Role: "assistant", Content: test.response},
				}}})
			})
			input := domain.AssistantRequest{Prompt: test.prompt, Model: "vendor/model", Mode: "auto"}
			blocks := []domain.AssistantBlock{{ID: "first", Page: 1, Text: "The deadline is Friday."}}
			result, err := service.Assist(t.Context(), input, blocks)
			if (err != nil) != test.wantError || result.Summary != test.summary || len(result.Edits) != test.wantEdits {
				t.Fatalf("Assist = %+v, %v", result, err)
			}
			if test.wantEdits > 0 && (result.Edits[0].BlockID != "first" ||
				result.Edits[0].Before != blocks[0].Text || result.Edits[0].After != "The deadline is Monday.") {
				t.Fatalf("unexpected proposal: %+v", result.Edits[0])
			}
		})
	}
}
