# Buildbestanden

`config.yml` bevat de metadata voor Wails en de ontwikkelinstellingen. De build gebruikt `appicon.png` voor het app-icoon en `windows/icon.ico` voor de Windows-binary en de installer. Wails genereert de platformmetadata in `bin/assets/` tijdens het bouwen.

`windows/nsis/project.nsi` bevat de Folio-installer, inclusief het wachten op de oude app en het opnieuw openen van Folio bij installatie van een update.

## Windows release verification

`wails3 package` rebuilds the frontend and application and replaces the installer for the target architecture. The application uses an `asInvoker` manifest and per-monitor DPI support. The installer requests elevation for its machine-wide install and uses standard NSIS zlib compression. UPX is absent from the build. Interactive setup offers Start Menu and desktop shortcuts and a launch option. Silent updates preserve existing shortcuts. On Windows, setup hands launch requests to Explorer and waits for the previous Folio process during an update.

The inspected installer and application were unsigned. The previous installer also invoked hidden PowerShell after updating. Both are relevant to the investigation, but the vendor diagnosis requires the original flagged artifact and detection record. The bundled WebView2 bootstrapper is a separate, Microsoft-signed dependency.

For distribution, run `wails3 build` with `RELEASE_TAG` and `WINDOWS_VERSION` set. Authenticode-sign and timestamp `build/bin/Folio_V2.exe`, run `wails3 task windows:installer` to package that executable, then sign and timestamp the resulting installer. A trusted OV or EV certificate or Microsoft Artifact Signing can supply the publisher identity. Verify both signatures and the installer SHA-256 before publishing. SmartScreen checks reputation as well as publisher identity. A new signed binary can still trigger a warning, including with an EV certificate. [Microsoft signing options](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options) · [Microsoft SmartScreen reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)

For a Defender Antivirus or AVG detection, record the detection name, engine and definition versions, and the SHA-256 of the exact file flagged. Submit that file to the affected vendor for review. AVG also requests the alert ID. [Microsoft file submission](https://www.microsoft.com/en-us/wdsi/filesubmission) · [AVG file submission](https://support.avg.com/SupportArticleView?l=en&urlName=avg-submit-file-url)
