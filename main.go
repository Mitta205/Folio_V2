package main

import (
	"embed"
	"log"

	"Folio_V2/internal/app"
	"Folio_V2/internal/pdf"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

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

	studio, startup, shutdown := app.New(renderer, Version)
	err = wails.Run(&options.App{
		Title: "Folio - PDF studio",
		Width: 1200, Height: 860, MinWidth: 640, MinHeight: 420,
		WindowStartState: options.Maximised,
		AssetServer:      &assetserver.Options{Assets: assets},
		BackgroundColour: &options.RGBA{R: 238, G: 240, B: 244, A: 255},
		OnStartup:        startup,
		OnShutdown:       shutdown,
		DragAndDrop:      &options.DragAndDrop{EnableFileDrop: true},
		Bind:             []interface{}{studio},
	})
	if err != nil {
		log.Print(err)
	}
}
