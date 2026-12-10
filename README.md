# Folio — PDF studio

Folio gebruikt Wails 3.0.0, Go 1.26 of nieuwer en een React-frontend. Installeer de bijbehorende CLI met `go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0`.

- `wails3 dev` start Folio met Vite en herlaadt bij wijzigingen.
- `wails3 build` bouwt de desktopapp naar `build/bin/`.
- `wails3 package` maakt op Windows een NSIS-installer. Hiervoor moet `makensis` op het pad staan.
- `wails3 task bindings` genereert de TypeScript-bindings in `frontend/bindings/`.

De releaseworkflow levert het versienummer uit de Git-tag door aan de app, de Windows-binary en de installer. De bouw- en ontwikkelconfiguratie staat in [build/config.yml](build/config.yml) en [Taskfile.yml](Taskfile.yml).
