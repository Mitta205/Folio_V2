package app

import (
	"context"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
)

type App struct {
	wailsCtx context.Context
	ready    chan struct{}
	lifetime context.Context
	pdf      *pdf.Service
}

func New(renderer pdf.PageRenderer) (*App, func(context.Context), func(context.Context)) {
	lifetime, cancel := context.WithCancel(context.Background())
	app := &App{ready: make(chan struct{}), lifetime: lifetime, pdf: pdf.NewService(renderer)}
	startup := func(ctx context.Context) {
		app.wailsCtx = ctx
		close(app.ready)
	}
	shutdown := func(context.Context) { cancel() }
	return app, startup, shutdown
}

func (a *App) DefaultSettings() domain.StudioSettings {
	return domain.DefaultSettings()
}
