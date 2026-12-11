# Folio — PDF studio

Folio gebruikt Wails 3.0.0, Go 1.26 of nieuwer en een React-frontend. Installeer de bijbehorende CLI met `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0`.

- `wails3 dev` start Folio met Vite en herlaadt bij wijzigingen.
- `wails3 build` bouwt de desktopapp naar `build/bin/`.
- `wails3 package` maakt op Windows een NSIS-installer. Hiervoor moet `makensis` op het pad staan.
- `wails3 task bindings` genereert de TypeScript-bindings in `frontend/bindings/`.

De releaseworkflow levert het versienummer uit de Git-tag door aan de app, de Windows-binary en de installer. De bouw- en ontwikkelconfiguratie staat in [build/config.yml](build/config.yml) en [Taskfile.yml](Taskfile.yml).

## Zwevende panelen en PDF-objecten

Sleep een paneeltitel buiten het editorvenster of gebruik de knop **Losmaken**. Het paneel opent in een apart WebView-venster en deelt de documentstatus en het thema met de editor. Verplaats het via de titelbalk van Windows. Sluiten van het venster zet het paneel terug in de editor. Bij een herstart verschijnen losgemaakte panelen als zwevende panelen binnen de editor.

Gebruik **Annotatie of object selecteren** of **Documentobjecten** om een ingesloten afbeelding te kiezen. Tijdens het slepen volgt het selectiekader de muis. De pagina toont de nieuwe positie zodra de voorvertoning klaar is. Folio verplaatst de afbeeldingsinhoud in de geëxporteerde PDF en plaatst die boven de oorspronkelijke pagina-inhoud. Het exportbestand behoudt de oorspronkelijke afbeeldingsresource bij XObjects.

De [Windows-release-instructies](build/README.md) beschrijven de installatieopties, ondertekening en het melden van foutpositieve detecties.
