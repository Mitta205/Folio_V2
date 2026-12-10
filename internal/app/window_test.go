package app

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestFitStartupWindow(t *testing.T) {
	for _, tt := range []struct {
		name                  string
		screen                *application.Screen
		wantWidth, wantHeight int
	}{
		{"normal work area", &application.Screen{WorkArea: application.Rect{Width: 1920, Height: 1040}}, 1200, 860},
		{"small work area", &application.Screen{WorkArea: application.Rect{Width: 1024, Height: 728}}, 1024, 728},
		{"missing screen", nil, 0, 0},
		{"invalid work area", &application.Screen{WorkArea: application.Rect{Width: 1920}}, 0, 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			window := &startupWindow{}
			fitStartupWindow(window, tt.screen)
			if window.width != tt.wantWidth || window.height != tt.wantHeight {
				t.Fatalf("got size %d × %d, want %d × %d", window.width, window.height, tt.wantWidth, tt.wantHeight)
			}
			if tt.wantWidth == 0 && window.screen != nil || tt.wantWidth > 0 && window.screen != tt.screen {
				t.Fatalf("unexpected startup screen: %v", window.screen)
			}
		})
	}
}

type startupWindow struct {
	application.Window
	width, height int
	screen        *application.Screen
}

func (w *startupWindow) SetSize(width, height int) application.Window {
	w.width, w.height = width, height
	return w
}

func (w *startupWindow) SetScreen(screen *application.Screen) application.Window {
	w.screen = screen
	return w
}
