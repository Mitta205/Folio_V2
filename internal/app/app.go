package app

import (
	"context"
	"errors"
	"runtime"
	"sync"

	"Folio_V2/internal/ai"
	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
	"Folio_V2/internal/storage"
	"Folio_V2/internal/updater"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	MainWindow   = "main"
	WindowWidth  = 1200
	WindowHeight = 860
)

type App struct {
	desktop  *application.App
	window   application.Window
	lifetime context.Context
	pdf      *pdf.Service
	ai       *ai.Service
	updater  *updater.Service
	version  string
	mu       sync.Mutex
	store    *storage.Store
	settings domain.StudioPreferences
	active   *documentSession
	text     textResources
}

func New(renderer pdf.PageRenderer, version string) *App {
	return &App{
		pdf:   pdf.NewService(renderer),
		store: storage.New(""), settings: domain.DefaultPreferences(), ai: ai.NewService(""),
		updater: updater.NewService(), version: version,
	}
}

func (a *App) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	a.desktop = application.Get()
	window, ok := a.desktop.Window.GetByName(MainWindow)
	if !ok {
		return errors.New("Folio main window is unavailable")
	}
	a.window = window
	fitStartupWindow(window, a.desktop.Screen.GetPrimary())
	a.lifetime = pdf.WithFontLibrary(ctx, a.store.LoadFonts)
	if runtime.GOOS == "windows" && a.version != "dev" {
		go a.checkForUpdate()
	}
	return nil
}

func fitStartupWindow(window application.Window, screen *application.Screen) {
	if screen == nil || screen.WorkArea.Width <= 0 || screen.WorkArea.Height <= 0 {
		return
	}
	window.SetSize(min(WindowWidth, screen.WorkArea.Width), min(WindowHeight, screen.WorkArea.Height))
	window.SetScreen(screen)
}

func (a *App) ServiceShutdown() error {
	discardErr := a.updater.Discard()
	a.mu.Lock()
	defer a.mu.Unlock()
	return errors.Join(discardErr, a.flushDraft())
}

func (a *App) checkForUpdate() {
	_, err := a.updater.Check(a.lifetime, a.version, func() {
		if a.lifetime.Err() == nil {
			a.desktop.Event.Emit("updater:status")
		}
	})
	if err != nil && a.lifetime.Err() == nil {
		a.desktop.Logger.Error("Update check failed", "error", err)
	}
}

func (a *App) UpdateStatus() updater.Status {
	status := a.updater.Status()
	if status.Phase != "" {
		return status
	}
	status.Version = a.version
	switch {
	case a.version == "dev":
		status.Phase = "development"
	case runtime.GOOS != "windows":
		status.Phase = "unsupported"
	default:
		status.Phase = "checking"
	}
	return status
}

func (a *App) InstallUpdate() error {
	if err := a.updater.Install(); err != nil {
		a.desktop.Logger.Error("Install update failed", "error", err)
		return err
	}
	a.desktop.Quit()
	return nil
}

func (a *App) CopyText(text string) bool {
	return application.InvokeSyncWithResult(func() bool { return a.desktop.Clipboard.SetText(text) })
}

func (a *App) DefaultPreferences() domain.StudioPreferences {
	return domain.DefaultPreferences()
}
