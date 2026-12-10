# Folio_V2 — Modulaire Desktop UX Redesign Spec

## 1. Doel & Context
We bouwen een compleet nieuwe, modulaire desktop-UX voor **Folio_V2**: een desktopapplicatie voor **PDF-bewerking** en **hybride font-extractie**.
- **Backend:** Go + Wails (blijft ongewijzigd qua kernlogica).
- **Frontend:** TypeScript, React 19, Vite 7.
- **Huidige code:** Inspecteer eerst de bestaande frontend- en settings-code (inclusief bestaande thema- en accentopties) voordat je iets weghaalt. Verplaats de oude UI-code veilig naar `frontend/src/_legacy/` zodat alle werkende Wails-aanroepen en features behouden blijven als referentie.

## 2. Verplichte Frontend Stack
Gebruik uitsluitend deze open-source libraries in `frontend/`:
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **UI-componenten:** `shadcn/ui` (Radix UI) voor menu's, dropdowns, popovers, tabs, sliders, tooltips, modals en contextmenu's
- **Vensters & Layout:** `dockview-react` voor versleepbare, herschaalbare, dockbare én losmaakbare (zwevende) panelen
- **Iconen:** `lucide-react`
- **State management:** `zustand` (UI-state, actieve tool, zichtbare panelen, thema/accent)
- **Sneltoetsen:** `react-hotkeys-hook`
- **Meldingen & Snelmenu:** `sonner` (toasts) en `cmdk` (Command Palette via `Ctrl+K`)

## 3. Visuele Richting (Inspiratie, géén kopie)
De 3 bijgevoegde referentie-screenshots dienen **uitsluitend als inspiratie** voor rust, contrast, compactheid en desktop-ergonomie—maak ze niet 1-op-1 na.
- **Stijl:** Gemiddeld minimalistisch, strakke pro-tool uitstraling met hoge informatiedichtheid zonder drukte.
- **Desktop-schaal:** Compacte typografie (`12px`–`13px`), krappe maar consistente spacing (`h-7` / `h-8` knoppen en inputs), haarscherpe `1px` scheidingslijnen en duidelijke visuele hiërarchie.
- **Slimme UX voor een PDF-editor:** Denk zelfstandig na over de beste indeling voor PDF-bewerking en font-extractie. Neem sterke patronen uit de voorbeelden mee (zoals een gecentreerd document-canvas, optionele linialen/zoom-controls, een smalle verticale gereedschapsbalk en gestructureerde zijpanelen), maar pas elk onderdeel doelgericht aan op PDF-workflows.

## 4. Minimalisme & Slimme Menustructuur
Houd het hoofdscherm opgeruimd door bewust te scheiden tussen **direct zichtbaar** en **gegroepeerd**:
- **Direct zichtbaar:** Alleen de meest gebruikte kernacties (document openen/opslaan, actieve PDF-tools, zoom, paginanavigatie en primaire export/extract-actie).
- **Onder dropdowns, popovers of sub-menu's:** Secundaire acties, geavanceerde exportopties, weergave-instellingen (zoals linialen/raster), batch-acties en zelden gebruikte tools.
- **Contextgevoelig:** Laat de rechter-inspector alleen relevante eigenschappen tonen voor het huidige geselecteerde object of de actieve tool, met inklapbare secties (accordions) voor details.
- **Command Palette (`Ctrl+K`):** Maak alle tools, panelen en acties ook direct doorzoekbaar.

## 5. Modulaire Vensters (Photoshop-stijl met Dockview)
Implementeer een volwaardig modulair paneelsysteem met `dockview-react`:
- **Vrij verplaatsbaar:** Alle panelen (zoals *Pages / Thumbnails*, *Layers / Document Tree*, *Properties Inspector*, *Font Extractor*, *History / Logs*) kunnen worden versleept, gedockt, als tabbladen gegroepeerd, herschaald of als zwevend venster worden losgetrokken.
- **Aan- en uitzetten (`Window`-menu):** Voeg een `Window`-dropdown toe in de bovenste menubalk (zoals in Photoshop) waarmee gebruikers elk paneel individueel aan of uit kunnen vinken, plus een optie **Reset Workspace** om de standaardindeling te herstellen.
- **Layout-persistentie:** Sla de aangepaste vensterindeling en zichtbaarheid van panelen automatisch op (bijv. in `localStorage` of via de app-settings) zodat de gebruiker zijn eigen werkruimte behoudt na herstart.

## 6. Thema's, Light/Dark Mode & Accenten (Instellingen)
Inspecteer de huidige instellingen van Folio_V2 (zowel in de Go-settings als de huidige frontend) en neem **alle bestaande light/dark modi en accentkleuren** over in het nieuwe design system:
- Bouw het kleurensysteem op met semantische CSS-variabelen (`--bg-canvas`, `--bg-panel`, `--border-subtle`, `--accent`, etc.) gekoppeld aan Tailwind, zodat zowel Light Mode, Dark Mode als alle accentkleuren overal consistent doorwerken (inclusief de `dockview-react` thema-overrides).
- Maak een overzichtelijke **Settings-modal of -paneel** waarin de gebruiker direct live kan wisselen tussen thema's (Light/Dark/System) en de beschikbare accentkleuren, gekoppeld aan de bestaande Go-settings service.

## 7. Architectuurregels
- **Volg `AGENTS.md` strikt:** Alle grenzen, conventies en verboden uit `AGENTS.md` zijn leidend boven deze spec.
- **Raak de Go-kern niet ongevraagd aan. Bewerk gegenereerde bindings in `frontend/bindings/` nooit handmatig.**
- **Strikt modulair:**
  - `frontend/src/components/layout/` — AppShell, TopMenuBar, ToolRail, DockviewWorkspace, StatusBar
  - `frontend/src/components/panels/` — Losse, zelfstandige panelen (elk paneel is een eigen module)
  - `frontend/src/components/ui/` — `shadcn/ui` basiscomponenten
  - `frontend/src/services/` — Alle communicatie met de gegenereerde Go-bindings en Wails-events (geen directe Wails-imports in UI-componenten)
  - `frontend/src/store/` — Zustand stores (`useWorkspaceStore`, `useThemeStore`, etc.)
- Zorg dat de app op elk moment foutloos bouwt en draait onder `wails3 dev`.

## 8. Werkwijze (Gefaseerd)
Werk strikt in deze fases en vraag om akkoord na Fase 0:
1. **Fase 0 — Analyse & Ontwerpvoorstel (nog geen code wijzigen):**
   - Inspecteer de huidige codebase om alle bestaande features, tools en theme/accent-instellingen in kaart te brengen.
   - Geef een concreet voorstel voor:
     a) De ideale paneel- en schermindeling voor Folio_V2.
     b) Welke opties direct zichtbaar blijven en welke onder dropdown-menu's, popovers of het `Window`-menu vallen.
     c) Hoe de bestaande thema's/accenten worden gemapt op het nieuwe Tailwind + Dockview design system.
2. **Fase 1 — Setup & Modulaire Shell:**
   - Installeer/configureer de stack, verplaats oude UI naar `src/_legacy/`, bouw de complete lege shell met werkend `dockview-react` paneelsysteem, `Window`-togglemenu, `Settings` met alle thema's/accenten en realistische placeholder-data.
3. **Fase 2 — Feature-integratie:**
   - Koppel paneel voor paneel de echte Go/Wails-functionaliteit uit `_legacy/` aan via `src/services/`.
