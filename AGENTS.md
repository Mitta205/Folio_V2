# AGENTS.md — Strenge Spelregels voor AI-Ontwikkeling (Folio V2 — Go + Wails)

Dit bestand bevat de **bindende ontwikkelregels** voor elke AI-programmeur die aan **Folio V2** werkt. Overtreding van een regel in dit document maakt een oplossing ongeldig en vereist onmiddellijke correctie voordat een taak als afgerond mag worden gemeld.

---

## 1. Verplicht Vooronderzoek vóór Elke Taak

Voordat je één regel code schrijft of wijzigt:
1. Identificeer in welke **bouwfase (Fase 1 t/m 6)** uit `ARCHITECTURE.md` je werkt.
2. Lees de relevante secties van:
   - `ARCHITECTURE.md` (exacte mappen, toegestane bestanden en fase-scope)
   - `SPEC.md` (gewenst gedrag en sneltoetsen)
   - `EDGE_CASES.md` (alle `EC-xx` eisen die op deze fase van toepassing zijn)
   - `UX_SPECS.md` (kleuren, tokens, lay-out en knoppen)
3. Plan je wijzigingen expliciet binnen de grenzen van de huidige fase.

---

## 2. Gouden Regel #1 — Strikte Scheiding: NUL PDF-Logica in de Frontend

- **ALLE PDF-logica hoort uitsluitend in `internal/pdf/` (Go, met `pdfcpu` als kernbibliotheek).**
- De frontend (`frontend/`) is strikt een **dunne UI- en interactielaag**:
  - **VERBODEN** in `frontend/package.json` en `frontend/src/`: `pdfjs-dist`, `pdf-lib`, `@pdf-lib/fontkit`, `opentype.js`, `jspdf`, `pdfmake`, `pdf-parse`, of enige andere client-side PDF- of OpenType-parser/generator.
  - **VERBODEN** in `frontend/src/`: het inspecteren van PDF-bytes, berekenen van PDF-coördinaattransformaties voor export, clusteren van PDF-tekstspans, samplen van pixelkleuren uit PDF-canvassen voor maskering, of parsen van fonttabellen.
  - **VERBODEN** in `internal/app/`: rechtstreeks aanroepen van `pdfcpu` of bevatten van PDF-algoritmes. `internal/app/` is uitsluitend een dunne Wails-binding-facade die valideert/doorgeeft aan `internal/pdf/`, `internal/storage/`, `internal/history/` en `internal/ai/`.
- Alle PDF-operaties (openen, valideren, renderen naar preview-beeld, paginabeheer, tekstextractie, kleur-sampling, font-inspectie, glyph-geometrie, `.otf`-compilatie en vector-export) worden in `internal/pdf/` geïmplementeerd en via `internal/app/` ontsloten.

---

## 3. Gouden Regel #2 — Kleine, Overzichtelijke Bestanden & Functies

In V1 groeiden enkele bestanden uit tot duizenden regels (o.a. `App.tsx` > 2.500 regels, `fontForgeEngine.ts` > 3.600 regels). Dat is in V2 **strikt verboden**.

- **Go-bestanden (`internal/**/*.go`)**:
  - Richtlijn: **maximaal 250 regels**, harde bovengrens **350 regels** per bestand (exclusief test-fixtures).
  - Eén heldere verantwoordelijkheid per bestand (zie mappenstructuur in `ARCHITECTURE.md`).
  - Functies: houd functies compact (**maximaal ~50 regels**); splits complexe pijplijnen op in kleine, benoemde hulpfuncties.
- **React/TypeScript-bestanden (`frontend/src/**/*.{ts,tsx}`)**:
  - Richtlijn: **maximaal 200 regels**, harde bovengrens **280 regels** per component of hook.
  - Splits grote schermen direct op in subcomponenten (bijv. losse tabs, losse inspector-panelen, losse modals) en verplaats complexe interactielogica naar hooks in `frontend/src/hooks/`.
- Als een bestand tijdens het bouwen over de bovengrens dreigt te gaan: **splits het direct op** binnen de toegestane map van de huidige fase.

---

## 4. Gouden Regel #3 — Altijd Go Unit Tests voor Elke PDF-Functie

- **Elke geëxporteerde functie én elke kritieke algoritmische hulpfunctie in `internal/pdf/` MOET gedekt zijn door Go unit tests in een bijbehorend `*_test.go` bestand.**
- **Wat verplicht getest moet worden**:
  1. **Happy path**: Correcte uitkomst op echte, deterministische test-PDF's (gegenereerd via `internal/pdf/testutil/fixtures.go`).
  2. **Randgevallen uit `EDGE_CASES.md`**: Test expliciet de van toepassing zijnde `EC-xx` regels (bijv. ongeldige/corrupte PDF-invoer `EC-02`, laatste pagina verwijderen geblokkeerd `EC-03`, alle 4 rotatiekwadranten `EC-11`, kolomscheiding bij tekstextractie `EC-14`, origineel vs. nieuw tekstblok verwijderen `EC-15`, WinAnsi-sanitisatie `EC-13`, cyclusdetectie in Form XObjects `EC-27`, winding-onafhankelijke contourverdikking zonder binnen-inversie `EC-30`, enz.).
  3. **Export-validatie**: Elke test die een PDF genereert of aanpast (merge, extract, rotate, export) moet de uitvoer valide laten keuren door **`pdfcpu` validatie** om te garanderen dat de gegenereerde PDF 100% spec-conform is.
  4. **Geen vals-groene tests**:
     - Gebruik **nooit** `t.Skip(...)` om een falende test te omzeilen.
     - Commentarieer nooit assertions uit om tests te laten slagen.
     - Gebruik geen trage externe netwerkcalls in unit tests (mock OpenRouter via `httptest.NewServer` in `internal/ai/ai_test.go`).
- **Verplichte testcommando's vóór oplevering**:
  ```bash
  go vet ./...
  go test -race ./...
  ```
  Beide commando's moeten met exitcode `0` en nul warnings/races slagen.

---

## 5. Gouden Regel #4 — Strikte Fase-Discipline (Nooit Buiten de Huidige Fase Wijzigen)

- **Werk uitsluitend aan de ene bouwfase die de gebruiker heeft opgedragen.**
- **Raak GEEN enkel bestand aan buiten de expliciete `Scope`-lijst van die fase in `ARCHITECTURE.md`**, met als enige uitzondering direct benodigde registratie in `internal/app/app.go` of `go.mod`/`go.sum` wanneer die fase nieuwe bindings of Go-packages introduceert.
- **Verboden gedrag**:
  - Alvast bestanden, stubs, lege placeholders of types aanmaken voor een latere fase (*"ik zet alvast `internal/ai/` klaar"* → **FOUT**).
  - Ongevraagd refactoren, hernoemen of herformatteren van reeds afgeronde bestanden uit eerdere fases.
  - Handmatig bewerken van bestanden in `frontend/wailsjs/` (deze worden uitsluitend door Wails gegenereerd).
- **Verplichte scope-controle vóór afronding**:
  Controleer altijd de lijst met gewijzigde/nieuwe bestanden (`git status --short`) tegen de scope van de huidige fase in `ARCHITECTURE.md`. Staat er een bestand bij dat niet bij deze fase hoort, draai die wijziging terug of vraag eerst expliciet toestemming.

---

## 6. Codekwaliteit, Beveiliging & UI-Regels

### 6.1 Go Backend (`internal/`)
- **Immutability**: Muteer nooit gedeelde bron-PDF `[]byte` slices (`EC-01`). Geef altijd kopieën of read-only `bytes.Reader` instanties door aan `pdfcpu`.
- **Foutafhandeling**: Negeer nooit een `error` (`_ = fn()` is verboden). Wrap fouten met context: `fmt.Errorf("pdf.RotatePages: %w", err)`.
- **Annuleerbaarheid**: Lange operaties (paginarenderen, font-extractie, AI-aanroepen, batch-export) moeten `context.Context` accepteren en netjes stoppen bij annulering (`EC-05`).
- **Geen globale mutabele state**: Gebruik expliciete structs met dependency injection via constructors (`NewService(...)`) en `sync.RWMutex` waar concurrentie optreedt.
- **Beveiliging & Opslag**:
  - Sla geheimen (OpenRouter API-sleutel) nooit op in frontend-code, logs of standaard configbestanden; gebruik `0600` permissies in de Go-backend (`EC-32`).
  - Schrijf persistente bestanden altijd atomair via tijdelijk bestand + rename (`internal/storage/atomic.go`, `EC-26`).

### 6.2 React / TypeScript Frontend (`frontend/src/`)
- **Strict TypeScript**: `strict: true`, geen `any`, geen `@ts-ignore`. Gebruik uitsluitend de door Wails gegenereerde modellen en binding-signatures.
- **100% Design-Token Discipline (`EC-35`)**:
  - Gebruik voor **alle** oppervlakken, randen, tekst en accenten de semantische CSS-variabelen uit `frontend/src/styles/tokens.css` (`--color-canvas`, `--color-surface`, `--color-surface-subtle`, `--color-border-hairline`, `--color-ink`, `--color-accent`, enz.).
  - **Hardcoded licht-modus hexkleuren** (zoals `bg-white`, `border-[#E2E5EC]`, `text-[#111827]` op UI-chrome) zijn **verboden** — uitzondering is uitsluitend `--color-paper` (`#FFFFFF`) voor het PDF-vel zelf en vaste semantische kleurstalen (notitie-swatches, handtekening-inkt).
- **Geen browser-popups of dode code**: Gebruik nooit `window.alert`, `window.confirm` of `window.prompt`. Voeg geen ongevraagde features, dummy-knoppen of dode fallback-paden toe.

---

## 7. Verplichte Oplever-Checklist (Definition of Done)

Meld een taak of bouwfase pas als **klaar** nadat alle onderstaande punten zijn geverifieerd:

- [ ] **Scope-check**: Alleen bestanden binnen de huidige fase uit `ARCHITECTURE.md` zijn aangemaakt of gewijzigd.
- [ ] **Architectuur-check**: `frontend/package.json` en `frontend/src/` bevatten nul PDF- of font-parsing libraries of PDF-logica; alle PDF-code staat in `internal/pdf/` met `pdfcpu`.
- [ ] **Bestandsgrootte-check**: Geen enkel nieuw of gewijzigd bestand overschrijdt de maximale bestandsgrootte (Go ≤ 350 regels, React/TS ≤ 280 regels).
- [ ] **Go Tests & Vet**: `go vet ./...` en `go test -race ./...` slagen 100%, inclusief unit tests voor elke nieuwe/gewijzigde functie in `internal/pdf/` en de relevante `EC-xx` randgevallen.
- [ ] **Frontend Build & Typecheck**: `npm run build` en `npx tsc --noEmit` in `frontend/` slagen zonder fouten.
- [ ] **Thema-check (`EC-35`)**: Alle nieuwe UI-componenten respecteren `Light Studio`, `Warm Paper`, `Dark Slate` en alle 6 accentkleuren via design-tokens.
