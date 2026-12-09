package app

import (
	"context"
	"log"
	"runtime"
	"sync"

	"Folio_V2/internal/ai"
	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
	"Folio_V2/internal/storage"
	"Folio_V2/internal/updater"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	wailsCtx context.Context
	ready    chan struct{}
	lifetime context.Context
	pdf      *pdf.Service
	ai       *ai.Service
	updater  *updater.Service
	mu       sync.Mutex
	store    *storage.Store
	settings domain.StudioPreferences
	active   *documentSession
	text     textResources
}

func New(renderer pdf.PageRenderer, version string) (*App, func(context.Context), func(context.Context)) {
	lifetime, cancel := context.WithCancel(context.Background())
	app := &App{
		ready: make(chan struct{}), lifetime: lifetime, pdf: pdf.NewService(renderer),
		store: storage.New(""), settings: domain.DefaultPreferences(), ai: ai.NewService(""),
		updater: updater.NewService(),
	}
	app.lifetime = pdf.WithFontLibrary(app.lifetime, app.store.LoadFonts)
	startup := func(ctx context.Context) {
		app.wailsCtx = ctx
		close(app.ready)
		if runtime.GOOS == "windows" && version != "dev" {
			go app.checkForUpdate(ctx, version)
		}
	}
	shutdown := func(context.Context) {
		cancel()
		if err := app.updater.Discard(); err != nil {
			log.Print(err)
		}
		app.mu.Lock()
		defer app.mu.Unlock()
		if err := app.flushDraft(); err != nil {
			log.Print(err)
		}
	}
	return app, startup, shutdown
}

func (a *App) checkForUpdate(ctx context.Context, version string) {
	ready, err := a.updater.Check(a.lifetime, version)
	if err != nil {
		if a.lifetime.Err() == nil {
			log.Printf("update check: %v", err)
		}
		return
	}
	if ready != "" && a.lifetime.Err() == nil {
		wailsruntime.EventsEmit(ctx, "updater:ready", ready)
	}
}

func (a *App) ReadyUpdate() string {
	return a.updater.ReadyVersion()
}

func (a *App) InstallUpdate() error {
	<-a.ready
	if err := a.updater.Install(); err != nil {
		log.Printf("install update: %v", err)
		return err
	}
	wailsruntime.Quit(a.wailsCtx)
	return nil
}

func (a *App) DefaultSettings() domain.StudioSettings {
	return domain.DefaultSettings()
}

func (a *App) DefaultPreferences() domain.StudioPreferences {
	return domain.DefaultPreferences()
}
