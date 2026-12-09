package history

import (
	"testing"

	"Folio_V2/internal/domain"
)

func TestEC23SingleCommitAndBranch(t *testing.T) {
	initial := domain.DocumentState{Title: "Original", Pages: []domain.PageRef{{ID: "page", SourceID: "source"}}}
	manager := New(initial, "Opened document", 25)
	proposed, err := manager.At(0)
	if err != nil {
		t.Fatal(err)
	}
	for _, title := range []string{"a", "ab", "abc"} {
		proposed.Title = title
	}
	if len(manager.Timeline().Entries) != 1 {
		t.Fatal("live edits leaked into the timeline")
	}
	manager.Record(proposed, "Renamed document", proposed.Title)
	timeline := manager.Timeline()
	if timeline.Index != 1 || len(timeline.Entries) != 2 || timeline.Entries[1].Detail != "abc" || timeline.Entries[1].TimeMS <= 0 {
		t.Fatalf("wrong history after commit: %+v", timeline)
	}
	manager.Move(0)
	if redo, err := manager.At(1); err != nil || redo.Title != "abc" {
		t.Fatalf("redo is unavailable: %+v, %v", redo, err)
	}
	proposed.Title = "Branch"
	proposed.Pages[0].SourceID = "new-source"
	manager.Record(proposed, "Merged pages", "")
	if next, err := manager.At(1); err != nil || next.Title != "Branch" || !manager.UsesSource("new-source") {
		t.Fatalf("future history wasn't replaced: %+v, %v", next, err)
	}
	if _, err := manager.At(2); err == nil {
		t.Fatal("an invalid future step is accessible")
	}
}

func TestEC24SnapshotsAndCurrentIndexAfterTrim(t *testing.T) {
	initial := domain.DocumentState{Pages: []domain.PageRef{{ID: "page", Rotation: 0}}}
	manager := New(initial, "Opened", 3)
	initial.Pages[0].Rotation = 90
	manager.Record(initial, "90°", "")
	initial.Pages[0].Rotation = 180
	manager.Record(initial, "180°", "")
	checkRotation(t, manager, 0, 0)
	checkRotation(t, manager, 1, 90)
	initial.Pages[0].Rotation = 270
	manager.Record(initial, "270°", "")
	if got := manager.Timeline(); got.Index != 2 || len(got.Entries) != 3 || got.Entries[0].Label != "90°" {
		t.Fatalf("index or origin is wrong after trimming: %+v", got)
	}
	checkRotation(t, manager, 0, 90)
	manager.Move(1)
	manager.SetLimit(1)
	if got := manager.Timeline(); got.Index != 0 || len(got.Entries) != 1 {
		t.Fatalf("changing limit moved the active snapshot: %+v", got)
	}
	checkRotation(t, manager, 0, 180)
}

func checkRotation(t *testing.T, manager *Manager, index, expected int) {
	t.Helper()
	state, err := manager.At(index)
	if err != nil || state.Pages[0].Rotation != expected {
		t.Fatalf("step %d: %+v, %v; want rotation %d", index, state, err, expected)
	}
	state.Pages[0].Rotation = -999
	again, err := manager.At(index)
	if err != nil || again.Pages[0].Rotation != expected {
		t.Fatal("returned snapshot shares its pages with the manager")
	}
}

func TestEC24OverlayPointsAreClonedForUndoAndRedo(t *testing.T) {
	state := domain.DocumentState{Overlays: []domain.Overlay{
		{ID: "ink", Kind: "pen", Points: []domain.PointPt{{X: 4, Y: 7}}},
	}}
	manager := New(state, "Opened draft", 25)
	state.Overlays[0].Points[0].X = 12
	manager.Record(state, "Moved annotation", "")
	for index, want := range []float64{4, 12} {
		snapshot, err := manager.At(index)
		if err != nil || snapshot.Overlays[0].Points[0].X != want {
			t.Fatalf("snapshot %d lost the annotation position: %+v, %v", index, snapshot, err)
		}
		snapshot.Overlays[0].Points[0].X = 999
		again, err := manager.At(index)
		if err != nil || again.Overlays[0].Points[0].X != want {
			t.Fatalf("snapshot %d points were mutated by the caller: %+v, %v", index, again, err)
		}
	}
}
