package app

import (
	"context"
	"log"
	"sync"

	"Folio_V2/internal/ai"
	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
	"Folio_V2/internal/storage"
)

type App struct {
	wailsCtx context.Context
	ready    chan struct{}
	lifetime context.Context
	pdf      *pdf.Service
	ai       *ai.Service
	mu       sync.Mutex
	store    *storage.Store
	settings domain.StudioPreferences
	active   *documentSession
	text     textResources
}

func New(renderer pdf.PageRenderer) (*App, func(context.Context), func(context.Context)) {
	lifetime, cancel := context.WithCancel(context.Background())
	app := &App{
		ready: make(chan struct{}), lifetime: lifetime, pdf: pdf.NewService(renderer),
		store: storage.New(""), settings: domain.DefaultPreferences(), ai: ai.NewService(""),
	}
	app.lifetime = pdf.WithFontLibrary(app.lifetime, app.store.LoadFonts)
	startup := func(ctx context.Context) {
		app.wailsCtx = ctx
		close(app.ready)
	}
	shutdown := func(context.Context) {
		cancel()
		app.mu.Lock()
		defer app.mu.Unlock()
		if err := app.flushDraft(); err != nil {
			log.Print(err)
		}
	}
	return app, startup, shutdown
}

func (a *App) DefaultSettings() domain.StudioSettings {
	return domain.DefaultSettings()
}

func (a *App) DefaultPreferences() domain.StudioPreferences {
	return domain.DefaultPreferences()
}
