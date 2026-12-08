# ARCHITECTURE.md — Wails V2 Architectuur & Bouwplan (Folio V2)

Dit document definieert de technische architectuur, exacte mappenstructuur en het gefaseerde bouwplan voor de herbouw van **Folio — Precision PDF Studio** in **Go + Wails v2** (Go-backend + React/TypeScript-frontend).

Alle functionele eisen, technische randgevallen en UI-details blijven verankerd in de drie begeleidende specificaties:
- **`SPEC.md`** — Alle werkende functies, bestandsacties en sneltoetsen.
- **`EDGE_CASES.md`** — De 35 harde technische eisen (`EC-01` t/m `EC-35`).
- **`UX_SPECS.md`** — Schermarchitectuur, designtokens, knoppen en gebruikersflows.

---

## 1. Architectuurprincipes (Harde Grenzen)

1. **Alle PDF-logica leeft strikt in `internal/pdf/` (Go + `pdfcpu`)**:
   - Openen, valideren (`%PDF-`), beheren van onveranderlijke PDF-bytes (`EC-01`), samenvoegen, extraheren, roteren, herschikken, tekst- en fontextractie, kleur-sampling, OpenType-compilatie, paginavoorvertoning en definitieve vector-PDF-export gebeuren **100% in Go** onder `internal/pdf/`.
   - De Go-library **`github.com/pdfcpu/pdfcpu`** vormt de kern voor alle PDF-structuur-, pagina-, fontresource-, validatie- en exportoperaties.
   - Omdat `pdfcpu` geen eigen rasterizer biedt voor paginabeelden op het scherm, wordt het renderen van paginapreviews geïsoleerd achter een kleine Go-interface (`PageRenderer`) binnen `internal/pdf/render.go` (bijv. via een Go/CGO- of pure-Go rasterizer-adapter zoals `go-fitz`/MuPDF of `pdfium` in Go), zodat de frontend ook voor weergave **nooit** zelf PDF-bytes hoeft te parsen.
2. **De frontend (`frontend/`) doet uitsluitend interface & interactie**:
   - React + TypeScript + Tailwind CSS v4 verzorgt de App Shell, thema's/designtokens (`UX_SPECS.md`), muis-/toetsenbordinteracties (slepen, resizen, inline typen, tekenen, gummen, zoomen) en toont de door Go geleverde paginabeelden en JSON-metadata.
   - De frontend importeert **geen enkele PDF- of font-parsing library** (geen `pdfjs-dist`, `pdf-lib`, `opentype.js`, `@pdf-lib/fontkit`).
3. **Coördinaten- & Datacontract**:
   - Alle posities en maten worden tussen Go en React uitsluitend uitgewisseld in **PDF-punten (`pt`)** met top-down UI-oorsprong voor het werkmodel; `internal/pdf/export.go` vertaalt dit deterministisch naar bottom-up PDF-coördinaten (`EC-10`, `EC-11`).
   - Alle communicatie loopt via getypeerde **Wails Bindings** (`internal/app/` → `frontend/wailsjs/go/`) en **Wails Events** voor voortgang (export, AI-batches, font-extractie).
   - Gevoelige gegevens (zoals de OpenRouter API-sleutel) verlaten de Go-backend nooit (`EC-32`).

---

## 2. Exacte Mappenstructuur

```text
folio-v2/
├── main.go                           # Wails v2 entrypoint (vensterconfig, asset-embed, lifecycle)
├── wails.json                        # Wails build- & frontend-configuratie
├── go.mod                            # Go-dependencies (o.a. wails/v2, pdfcpu)
├── go.sum
├── SPEC.md                           # Functionele specificatie
├── EDGE_CASES.md                     # Harde technische eisen (EC-01 t/m EC-35)
├── UX_SPECS.md                       # Visuele & UX-specificatie
├── ARCHITECTURE.md                   # Dit document
├── AGENTS.md                         # Strenge spelregels voor AI-ontwikkeling
│
├── internal/
│   ├── domain/                       # Gedeelde Go-datamodellen (geen PDF- of UI-afhankelijkheden)
│   │   ├── document.go               # StudioDocument, PageDescriptor, SourceMeta
│   │   ├── textblock.go              # TextBlock, TextStyle, RectPt, BgMatchMode
│   │   ├── overlay.go                # Markup, Note, Ink/Marker/Pencil, Shape, Image, Signature
│   │   ├── font.go                   # FontAuditEntry, HybridFontFamily, RetrievedGlyph, StyleVariant
│   │   ├── history.go                # HistoryEntry, HistoryState
│   │   ├── settings.go               # StudioSettings, Theme, Accent, Density
│   │   └── ai.go                     # AssistantRequest, EditProposal, GlyphSynthesisRequest
│   │
│   ├── pdf/                          # ENIGE plek met PDF-logica & pdfcpu (strikt geïsoleerd)
│   │   ├── doc.go                    # Package-overzicht & pdfcpu-configuratiehelpers
│   │   ├── source_store.go           # Onveranderlijke opslag van bron-PDF bytes (EC-01)
│   │   ├── validate.go               # Extensie-, MIME-, %PDF- magic-bytes & pdfcpu validatie (EC-02)
│   │   ├── pages.go                  # Merge, Extract, Rotate, Duplicate, Delete, Blank, Reorder (EC-03, EC-11)
│   │   ├── render.go                 # PageRenderer-interface + annuleerbare preview-rendering (EC-05, EC-07)
│   │   ├── text_extract.go           # Tekstextractie & regel-/alinea-clustering (EC-12, EC-14)
│   │   ├── color_sample.go           # Gekwantiseerde achtergrond- & hoog-contrast inkt-sampling (EC-17)
│   │   ├── export.go                 # Vector-PDF exportpipeline via pdfcpu (EC-04, EC-10, EC-11, EC-13, EC-15, EC-16)
│   │   ├── samples.go                # Programmatische generator voor de 3 sample-PDF's + MeridianBrand demo
│   │   ├── font_inspect.go           # Diepe PDF-fontinspectie, XObjects + SFNT name-tabel parser (EC-27)
│   │   ├── font_resolve.go           # 4-laags fontresolutie & vergelijkbare-font database
│   │   ├── glyph_extract.go          # Meerlaagse vector-glyph extractie + stam-/schuinte stijlscheiding (EC-28, EC-29)
│   │   ├── glyph_geometry.go         # Winding-onafhankelijke contourverdikking & 11.3° obliquing (EC-30)
│   │   ├── otf_compiler.go           # Spec-conforme OpenType .otf compilatie met OS/2-tabel (EC-31)
│   │   ├── testutil/                 # Helpers om deterministische test-PDF's in-memory te genereren
│   │   │   └── fixtures.go
│   │   ├── validate_test.go          # Verplichte Go unit tests per module (1-op-1 met bronbestanden)
│   │   ├── pages_test.go
│   │   ├── text_extract_test.go
│   │   ├── color_sample_test.go
│   │   ├── export_test.go
│   │   ├── font_inspect_test.go
│   │   ├── glyph_extract_test.go
│   │   ├── glyph_geometry_test.go
│   │   └── otf_compiler_test.go
│   │
│   ├── history/                      # Naamgegeven Undo/Redo-beheer met diepe klonen (EC-23, EC-24)
│   │   ├── manager.go
│   │   └── manager_test.go
│   │
│   ├── storage/                      # Lokale atomaire opslag op schijf / SQLite (EC-26, EC-32)
│   │   ├── paths.go                  # OS-specifieke app-data mappen
│   │   ├── atomic.go                 # Atomaire file writes (.tmp + rename)
│   │   ├── drafts.go                 # Concepten + bron-PDF's opslaan/laden/verwijderen
│   │   ├── signatures.go             # Opgeslagen handtekeningen (PNG + aspectRatio)
│   │   ├── fonts.go                  # Opgeslagen custom & Hybrid .otf/.ttf assets
│   │   ├── settings.go               # StudioSettings & recente kleuren
│   │   └── storage_test.go
│   │
│   ├── ai/                           # OpenRouter OAuth PKCE & AI-aanroepen (EC-32, EC-33, EC-34)
│   │   ├── oauth.go                  # Lokale loopback callback + PKCE S256 (10m TTL, 0600 sessiebestand)
│   │   ├── client.go                 # OpenRouter HTTP-client + 30m modelcatalogus-cache
│   │   ├── sanitize.go               # Invoerlimieten, model-regex, SVG-pad & edit-validatie
│   │   ├── assistant.go              # Document-edit voorstellen & samenvattingen
│   │   ├── glyph_synth.go            # Batch AI Missing-Glyph Synthesizer (annuleerbaar)
│   │   └── ai_test.go
│   │
│   └── app/                          # Dunne Wails-binding laag (verbindt frontend met internal/*)
│       ├── app.go                    # Hoofdstructuur + Wails startup/shutdown hooks
│       ├── file_bindings.go          # Open/Merge/Export/Extract/Samples/Drafts + native OS-dialogen
│       ├── edit_bindings.go          # Tekst, overlays, find/replace, undo/redo, color sampling
│       ├── page_bindings.go          # Reorder, rotate, duplicate, delete, insert blank
│       ├── font_bindings.go          # Font-audit, upload TTF/OTF, Hybrid Forge acties, OTF-export
│       └── ai_bindings.go            # OAuth connect/disconnect, modellen, assistant, glyph-synthese
│
└── frontend/                         # React 19 + TypeScript + Tailwind v4 (NUL PDF-logica)
    ├── index.html
    ├── package.json                  # Alleen UI-deps (React, Tailwind, Lucide) — GEEN PDF-packages
    ├── tsconfig.json
    ├── vite.config.ts
    ├── wailsjs/                      # Automatisch gegenereerd door Wails (nooit handmatig bewerken)
    └── src/
        ├── main.tsx
        ├── App.tsx                   # Dunne App Shell & routering tussen de 6 modi (< 250 regels)
        ├── styles/
        │   └── tokens.css            # Alle thema-, accent-, schaduw-, grid- & scrollbar-tokens (UX_SPECS, EC-35)
        ├── services/
        │   └── bridge.ts             # Getypeerde wrapper rond wailsjs/go/app & Wails Events
        ├── hooks/
        │   ├── useDocument.ts        # Documentstatus, auto-save debounce & history-sync
        │   ├── useViewportZoom.ts    # Zoom-clamping, 75ms debounce & viewport-center anchoring (EC-07..09)
        │   ├── useKeyboardShortcuts.ts # Centrale afhandeling van alle sneltoetsen uit SPEC.md §5
        │   └── useSettings.ts        # Thema-, accent- & density-applicatie op documentElement
        └── components/
            ├── layout/
            │   ├── TopHeaderBar.tsx          # Logo, inline titel, Saved, 6 modus-tabs, Export CTA
            │   ├── StudioToolbar.tsx         # Contextuele toolbar per modus + zoom + undo/redo
            │   └── LeftStudioRail.tsx        # 248px zijbalk container met 4 tabs
            ├── rail/
            │   ├── PagesTab.tsx              # Sleepbare paginathumbnails + Add Blank Page
            │   ├── NotesTab.tsx              # Filterbare plaknotities (All/Open/Resolved)
            │   ├── FontsTab.tsx              # Compacte font-audit & snelle substitutie
            │   └── FilesTab.tsx              # Open, Merge, Sample PDFs & Auto-Saved Drafts
            ├── canvas/
            │   ├── DocumentStage.tsx         # Scrollbare stage (min-w-max mx-auto), banners, dropzone
            │   ├── PageSheet.tsx             # Eén pagina: offscreen preview blit + interactielaag
            │   ├── TextBlockLayer.tsx        # Inline WYSIWYG blokken, handles & zwevende actiebalk
            │   ├── OverlayLayer.tsx          # Markups, Notes, Ink/Marker/Pencil, Shapes, Images, Gum
            │   ├── FindReplaceBar.tsx        # Zwevende zoek/vervang-balk (336px)
            │   └── HistoryPanel.tsx          # Zwevende tijdlijn linksonder (268px)
            ├── inspector/
            │   ├── RightDock.tsx             # 2-tab schakelaar (Format / Assistant)
            │   ├── TextFormatPanel.tsx       # Typografie, Optical Stroke, uitlijning, Background Match
            │   ├── OverlayFormatPanel.tsx    # Kleur, lijndikte, vulling, opacity, gum-straal, notitie
            │   ├── ColorWheelPicker.tsx      # HSV wiel + brightness + HEX/RGB + recente kleuren + Pipet
            │   └── AssistantPanel.tsx        # OpenRouter OAuth, modelkiezer, presets, diff-kaarten
            ├── modals/
            │   └── SignatureModal.tsx        # Draw / Type / Upload + auto-trim + Saved Signatures
            └── workspaces/
                ├── OrganizePagesView.tsx     # Multi-koloms paginabeheer
                ├── FontsWorkspace.tsx        # Hybrid Font Forge overzicht & stijltabs
                ├── GlyphMatrix.tsx           # Filterbare karaktermatrix & live Type Tester
                └── SettingsWorkspace.tsx     # 4 instellingenkaarten
```

---

## 3. Scheiding van Verantwoordelijkheden (Wie doet wat?)

| Verantwoordelijkheid | Waar? | Nooit in… |
| :--- | :--- | :--- |
| PDF openen, valideren, bronbytes vasthouden | `internal/pdf/validate.go`, `source_store.go` | `frontend/` |
| Pagina's samenvoegen, extraheren, roteren, herschikken | `internal/pdf/pages.go` (`pdfcpu`) | `frontend/`, `internal/app/` |
| Paginapreview renderen naar afbeelding (PNG/RGBA) | `internal/pdf/render.go` | `frontend/` |
| PDF-tekst extraheren & clusteren naar alinea's | `internal/pdf/text_extract.go` | `frontend/` |
| Achtergrond- & voorgrondkleur uit pagina samplen | `internal/pdf/color_sample.go` | `frontend/` |
| Definitieve vector-PDF bouwen en schrijven | `internal/pdf/export.go` (`pdfcpu`) | `frontend/` |
| Font-audit, SFNT `name`-parsing, glyph-extractie & `.otf` compilatie | `internal/pdf/font_*.go`, `glyph_*.go`, `otf_compiler.go` | `frontend/` |
| Drafts, handtekeningen, fonts & settings opslaan | `internal/storage/` | `frontend/` (`localStorage` niet voor documenten/secrets) |
| OpenRouter OAuth PKCE & AI API-calls | `internal/ai/` | `frontend/` |
| Layout, designtokens, muis-/toetsenbordbediening, previews tonen | `frontend/src/` | `internal/pdf/` |

---

## 4. Concreet Stappenplan — 6 Op Zichzelf Staande Bouwfases

Elke fase levert een **werkende, testbare applicatie** op. Een volgende fase start pas wanneer alle unit tests (`go test -race ./...`), typechecks (`tsc --noEmit`) en acceptatiecriteria van de lopende fase groen zijn.

### Fase 1 — Wails Fundament, App Shell & Basis PDF-Viewer
- **Doel**: Werkende desktop-app die lokale en voorbeeld-PDF's via `pdfcpu` valideert, veilig in Go bewaart en scherp weergeeft met vloeiende zoom, thema's en drag-and-drop.
- **Scope (toegestane bestanden)**:
  - `main.go`, `wails.json`, `go.mod`
  - `internal/domain/document.go`, `internal/domain/settings.go`
  - `internal/pdf/doc.go`, `source_store.go`, `validate.go`, `render.go`, `samples.go` + bijbehorende `*_test.go` en `testutil/fixtures.go`
  - `internal/app/app.go`, `file_bindings.go` (alleen Open & Sample laden)
  - `frontend/src/styles/tokens.css`, `services/bridge.ts`, `hooks/useViewportZoom.ts`, `hooks/useSettings.ts`, `App.tsx`
  - `frontend/src/components/layout/TopHeaderBar.tsx`, `StudioToolbar.tsx` (basis), `canvas/DocumentStage.tsx`, `canvas/PageSheet.tsx`
- **Buiten scope**: Bewerken van tekst, annotaties, opslag op schijf, paginamanipulatie, fonts, AI.
- **Harde eisen & Acceptatiecriteria**:
  - `EC-01`, `EC-02`, `EC-05`, `EC-06`, `EC-07`, `EC-08`, `EC-09`, `EC-35`.
  - App start op met Sample PDF #1 (*Q3 Enterprise Cloud Proposal*), opent lokale PDF's via OS-dialoog en drag-and-drop, zoomt tussen `40%–250%` zonder witte flits of left-clipping, en schakelt foutloos tussen de 3 thema's en 6 accentkleuren.
  - Go unit tests voor `validate.go`, `source_store.go`, `samples.go` en `render.go` slagen met `go test -race ./internal/pdf/...`.

### Fase 2 — Paginabeheer (Organize), Lokale Opslag, Instellingen & Undo-Fundament
- **Doel**: Volledige paginamanipulatie via `pdfcpu`, atomaire opslag van concepten en instellingen op schijf, en een betrouwbare Undo/Redo-basis.
- **Scope (toegestane bestanden)**:
  - `internal/domain/history.go`
  - `internal/pdf/pages.go` + `pages_test.go`
  - `internal/storage/paths.go`, `atomic.go`, `drafts.go`, `settings.go` + `storage_test.go`
  - `internal/history/manager.go` + `manager_test.go`
  - `internal/app/page_bindings.go`, uitbreiding `file_bindings.go` (Merge, Extract, Drafts, Rename)
  - `frontend/src/hooks/useDocument.ts`, `hooks/useKeyboardShortcuts.ts` (basis: Undo/Redo/Zoom)
  - `frontend/src/components/layout/LeftStudioRail.tsx`, `rail/PagesTab.tsx`, `rail/FilesTab.tsx`, `workspaces/OrganizePagesView.tsx`, `workspaces/SettingsWorkspace.tsx`, `canvas/HistoryPanel.tsx`
- **Buiten scope**: Tekstbewerking, annotaties, vector-export van tekst/overlays (alleen pagina-extractie via `pdfcpu`), fonts, AI.
- **Harde eisen & Acceptatiecriteria**:
  - `EC-03`, `EC-11` (pagina-rotatie), `EC-23`, `EC-24`, `EC-26`.
  - Gebruiker kan pagina's slepen, roteren (`±90°`), dupliceren, verwijderen (min. 1 pagina), blanco pagina toevoegen, een 2e PDF samenvoegen en geselecteerde pagina's als losse PDF extraheren.
  - Auto-save bewaart concepten atomair; bij herstart laadt het meest recente concept automatisch. Settings en History Panel werken volledig.
  - Go unit tests voor elke paginafunctie in `pages_test.go`, plus `history` en `storage` tests.

### Fase 3 — Inline Tekstbewerking, Reflow, Kleur-sampling & Zoeken/Vervangen
- **Doel**: Acrobat-achtige inline tekstbewerking met automatische regelclustering, achtergrond-/inktkleurdetectie, opmaakinspector, kleurenpipet en Find & Replace.
- **Scope (toegestane bestanden)**:
  - `internal/domain/textblock.go`
  - `internal/pdf/text_extract.go`, `color_sample.go` + `text_extract_test.go`, `color_sample_test.go`
  - `internal/pdf/pages.go` (alleen koppeling: her-extractie bij rotatie conform `EC-12`)
  - `internal/app/edit_bindings.go` (tekst- & kleur-bindings)
  - `frontend/src/components/canvas/TextBlockLayer.tsx`, `canvas/FindReplaceBar.tsx`
  - `frontend/src/components/inspector/RightDock.tsx`, `TextFormatPanel.tsx`, `ColorWheelPicker.tsx`
  - Uitbreiding `useKeyboardShortcuts.ts` (Find, Delete/Backspace, Pijltjes 1pt/10pt, Escape)
- **Buiten scope**: Annotaties/tekenen, handtekeningen, volledige vector-export, Hybrid Font Forge, AI.
- **Harde eisen & Acceptatiecriteria**:
  - `EC-12`, `EC-14`, `EC-15`, `EC-16`, `EC-17`, `EC-18`, `EC-25`.
  - Bestaande PDF-tekst is klikbaar, sleepbaar, hervormbaar (reflow), inline bewerkbaar, herstelbaar (*Revert to Original*) en maskeert originele regels met bemonsterde achtergrondkleur.
  - Nieuwe tekstvakken (`Add Text`), volledige HSV-kleurenkiezer met Pipet, Optical Stroke Thickness en Find & Replace (incl. `Replace All` met regex-escaping) werken met schone Undo-stappen.
  - Go unit tests dekken kolomscheiding, opsommingstekens, gekwantiseerde achtergrond-sampling en hoog-contrast inkt-sampling.

### Fase 4 — Annotaties, Tekenen, Handtekeningen & Volledige Vector-PDF Export
- **Doel**: Alle markeer-, teken-, vorm-, afbeelding- en handtekeningtools én de complete vector-exportpipeline in `internal/pdf/export.go` met `pdfcpu`.
- **Scope (toegestane bestanden)**:
  - `internal/domain/overlay.go`
  - `internal/storage/signatures.go` + uitbreiding `storage_test.go`
  - `internal/pdf/export.go` + `export_test.go`
  - `internal/app/edit_bindings.go` (overlays/signatures), `file_bindings.go` (Export Final PDF)
  - `frontend/src/components/canvas/OverlayLayer.tsx`, `rail/NotesTab.tsx`, `inspector/OverlayFormatPanel.tsx`, `modals/SignatureModal.tsx`
- **Buiten scope**: Diepe font-extractie / Hybrid Font Forge, AI Assistant.
- **Harde eisen & Acceptatiecriteria**:
  - `EC-04`, `EC-10`, `EC-11`, `EC-13`, `EC-15`, `EC-16`, `EC-19`, `EC-20`, `EC-21`, `EC-22`.
  - Alle tools in *Annotate* (`Highlight`, `Underline`, `Strike`, `Note`, `Pen`, `Marker`, `Pencil`, `Eraser`) en *Sign & Insert* (`Signature`, `Image`, 6 vormen, `Freehand`) werken conform `SPEC.md`.
  - *Export Final PDF* produceert een door `pdfcpu validate` goedgekeurde vector-PDF waarin rotaties, tekstwijzigingen, maskers, Optical Stroke, afbeeldingen (incl. WebP-conversie), vormen, inkt en genummerde notities pixel- en coördinaatgetrouw terechtkomen.
  - Uitgebreide Go unit tests in `export_test.go` (o.a. alle 4 rotatiekwadranten, WinAnsi-sanitisatie, corrupte afbeelding overslaan, `pdfcpu` validatie van de output).

### Fase 5 — Diepe Font-Inspectie & Hybrid Font Forge (Zonder AI)
- **Doel**: Volledige PDF-fontaudit, `.ttf`/`.otf` upload & opslag, en de volledige lokale Hybrid Font Forge (vector-extractie, stijlscheiding, dikte-afstelling, multi-weight `.otf` compilatie & export).
- **Scope (toegestane bestanden)**:
  - `internal/domain/font.go`
  - `internal/pdf/font_inspect.go`, `font_resolve.go`, `glyph_extract.go`, `glyph_geometry.go`, `otf_compiler.go` + alle 5 bijbehorende `*_test.go` bestanden
  - `internal/pdf/export.go` (koppeling: custom/Hybrid `.otf` embedding via `pdfcpu`)
  - `internal/storage/fonts.go` + uitbreiding `storage_test.go`
  - `internal/app/font_bindings.go`
  - `frontend/src/components/rail/FontsTab.tsx`, `workspaces/FontsWorkspace.tsx`, `workspaces/GlyphMatrix.tsx`
- **Buiten scope**: OpenRouter OAuth, AI Document Assistant, AI Missing-Glyph synthese.
- **Harde eisen & Acceptatiecriteria**:
  - `EC-27`, `EC-28`, `EC-29`, `EC-30`, `EC-31`.
  - Geobfusceerde PDF-fonts (`CIDFont+F1`, `g_d0_f1`, `TT0`) worden herleid via SFNT `name`-tabel; cyclusdetectie op Form XObjects is getest.
  - `MeridianBrand` demo-PDF extraheert zijn 39 vector-glyphs, scheidt Regular/Bold/Italic geometrisch, past dikte aan zonder contour-inversie, compileert geldige `.otf`-bestanden met OS/2 `usWeightClass` 400/700 en activeert ze direct in editor en PDF-export.
  - Alle font- en geometrie-unit tests in Go slagen met `-race`.

### Fase 6 — OpenRouter OAuth PKCE, AI Document Assistant & AI Glyph Synthesis
- **Doel**: Veilige OpenRouter-koppeling volledig vanuit de Go-backend, de AI Document Assistant met Before/After diff-review, en het aanvullen van ontbrekende glyphs in de Hybrid Font Forge.
- **Scope (toegestane bestanden)**:
  - `internal/domain/ai.go`
  - `internal/ai/oauth.go`, `client.go`, `sanitize.go`, `assistant.go`, `glyph_synth.go` + `ai_test.go`
  - `internal/app/ai_bindings.go`
  - `frontend/src/components/inspector/AssistantPanel.tsx`
  - Gerichte integratie in `workspaces/FontsWorkspace.tsx` (AI-synthese knop/modelkiezer/stop) en `workspaces/SettingsWorkspace.tsx` (OpenRouter sectie)
- **Buiten scope**: Wijzigingen aan kern-PDF-parsing, rendering of export.
- **Harde eisen & Acceptatiecriteria**:
  - `EC-32`, `EC-33`, `EC-34`.
  - OAuth PKCE (`S256`) bewaart sleutel uitsluitend in Go (`0600`, 90d TTL); verifier is eenmalig (`10m` TTL).
  - Modelcatalogus wordt 30 minuten gecachet en filtert routing-varianten; invoerlimieten (160 blokken / 2500 tekens / 4000 prompt / 24 glyphs) en uitvoer-sanitisatie (onbekende `blockId`, SVG-paden) zijn afgedwongen en getest in `ai_test.go`.
  - Diff-kaarten highlighten blokken live op het canvas, passen wijzigingen in één Undo-stap toe, en AI-glyphs vullen de Hybrid Font Forge aan met werkende Stop-knop en per-teken hergeneratie.
