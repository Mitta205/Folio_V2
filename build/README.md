# Buildbestanden

`config.yml` bevat de metadata voor Wails en de ontwikkelinstellingen. De build gebruikt `appicon.png` voor het app-icoon en `windows/icon.ico` voor de Windows-binary en de installer. Wails genereert de platformmetadata in `bin/assets/` tijdens het bouwen.

`windows/nsis/project.nsi` bevat de Folio-installer, inclusief het wachten op de oude app en het opnieuw openen van Folio bij installatie van een update.
