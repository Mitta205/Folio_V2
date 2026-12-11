package main

import (
	"embed"
	"log"
	"log/slog"

	"Folio_V2/internal/app"
	"Folio_V2/internal/pdf"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var icon []byte

// Version wordt tijdens het bouwen automatisch overschreven via -ldflags (bijv. v0.1.0).
var Version = "dev"

func main() {
	renderer, err := pdf.NewPDFiumRenderer()
	if err != nil {
		log.Print(err)
		return
	}
	defer func() {
		if err := renderer.Close(); err != nil {
			log.Print(err)
		}
	}()

	desktop := application.New(application.Options{
		Name:        "Folio",
		Description: "PDF Editor",
		Icon:        icon,
		Logger:      slog.Default(),
		Services:    []application.Service{application.NewService(app.New(renderer, Version))},
		Assets:      application.AssetOptions{Handler: application.AssetFileServerFS(assets)},
		Mac:         application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
	})
	window := desktop.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:  app.MainWindow,
		Title: "Folio - PDF studio",
		Width: app.WindowWidth, Height: app.WindowHeight, MinWidth: 720, MinHeight: 500,
		StartState:       application.WindowStateMaximised,
		BackgroundColour: application.NewRGB(238, 240, 244),
		EnableFileDrop:   true,
	})
	window.OnWindowEvent(events.Common.WindowFilesDropped, func(event *application.WindowEvent) {
		window.EmitEvent("folio:files-dropped", event.Context().DroppedFiles())
	})
	if err := desktop.Run(); err != nil {
		log.Print(err)
	}
}

func init() {
	application.RegisterEvent[[]string]("folio:files-dropped")
}
