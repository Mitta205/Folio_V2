# UX_SPECS.md — Schermopbouw, Visueel Ontwerp & Gebruikersnavigatie

Dit document beschrijft de volledige UI/UX van **Folio — Precision PDF Studio**: de schermarchitectuur, exacte kleur- en typografietokens, knoppeninventaris per zone en de gebruikersstromen door de applicatie, bedoeld als ontwerpreferentie voor V2 in Go + Wails.

---

## 1. Globale Schermarchitectuur (App Shell)

De applicatie gebruikt een vaste **full-viewport layout** (`100vh`, `overflow: hidden` op root) zodat alleen de inhoudelijke zones (paginastage, zijbalken, lijsten) intern scrollen en de werkbalken altijd direct bereikbaar blijven.

### 1.1 Structuur in de Editor-modi (`Edit`, `Annotate`, `Sign & Insert`)

```text
+----------------------------------------------------------------------------------+
| TOP HEADER BAR (h-12 / 48px)                                                     |
| [Folio Logo] [Bewerkbare bestandsnaam] [Saved] | [6 Modus-tabs] | [Export PDF]   |
+----------------------------------------------------------------------------------+
| CONTEXTUAL STUDIO TOOLBAR (h-11 / 44px)                                          |
| [Sidebar][Open] | [Undo][Redo][History x/y] | [Modus-tools] | [Find] | [Zoom][R] |
+-----------------+------------------------------------------------+---------------+
| LEFT STUDIO     | CENTER DOCUMENT STAGE (flex-1, scrollbaar)     | RIGHT DOCK    |
| RAIL (248px)    |                                                | (304-320px)   |
| [Pages|Notes|   |  (Optionele banner: Place Asset / Eyedropper)  | [Format |     |
|  Fonts|Files]   |  (Optioneel rechtsboven: Find & Replace 336px) |  Assistant]   |
|                 |                                                |               |
| - Thumbnails    |          +--------------------------+          | - Contextuele |
| - Notities      |          |   Zwevende PDF-pagina    |          |   Inspector   |
| - Font-audit    |          |   (wit papier + schaduw) |          |   of AI       |
| - Bestanden     |          +--------------------------+          |   Assistant   |
|                 |              Page 1 · 612 × 792 pt             |               |
|                 |  (Optioneel linksonder: History Panel 268px)   |               |
+-----------------+------------------------------------------------+---------------+
```

### 1.2 Structuur in de Full-Screen Werkmodi (`Organize`, `Fonts`, `Settings`)
- De **Top Header Bar** blijft altijd zichtbaar bovenaan zodat de gebruiker direct tussen alle 6 modi kan schakelen of kan exporteren.
- De **Contextual Studio Toolbar**, **Left Studio Rail** en **Right Dock** worden verborgen; het volledige gebied onder de bovenbalk wordt ingenomen door de betreffende werkruimte.

---

## 2. Visueel Ontwerpsysteem (Typografie, Kleuren & Thema's)

### 2.1 Typografie
| Rol | Lettertypefamilie | Gebruik |
| :--- | :--- | :--- |
| **Display / Koppen** (`--font-display`) | `Plus Jakarta Sans`, sans-serif | App-titel, paneelkoppen, dialoogtitels, sectietitels |
| **UI / Body** (`--font-sans`) | `DM Sans`, sans-serif | Knoppen, labels, menus, beschrijvingen, hulpteksten |
| **Monospace / Cijfers** (`--font-mono`) | `IBM Plex Mono`, monospace | Paginanummers, zoompercentage, `X/Y/W/H` in `pt`, HEX-kleuren, history-nummers, PDF-fontnamen, modelprijzen (altijd met `tabular-nums`) |
| **Handtekeningen (Type-tab)** | `Caveat` (script), `Playfair Display` (editorial italic), `DM Sans` (modern sans) | Preview en canvas-rendering van getypte handtekeningen |

### 2.2 Thema's (3 Kleurschema's)
Het PDF-papier zelf (`--color-paper`) blijft in alle thema's helder wit (`#FFFFFF`) voor kleurgetrouwe beoordeling van het document.

| CSS-token | Light Studio (standaard) | Warm Paper | Dark Slate |
| :--- | :--- | :--- | :--- |
| `--color-canvas` (achtergrond achter pagina's) | `#EEF0F4` | `#EFECE6` | `#0F131B` |
| `--color-paper` (PDF-vel) | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `--color-surface` (panelen, header, kaarten) | `#FFFFFF` | `#FAF8F4` | `#161B26` |
| `--color-surface-subtle` (toolbar, secundaire vakken) | `#F8F9FB` | `#F3EFE8` | `#1A202E` |
| `--color-border-hairline` (1px randen/scheiders) | `#E2E5EC` | `#E0D9CE` | `#273043` |
| `--color-ink` (primaire tekst) | `#111827` | `#1C1917` | `#F1F5F9` |
| `--color-ink-secondary` (secundaire tekst) | `#4B5563` | `#57534E` | `#CBD5E1` |
| `--color-ink-muted` (labels, bijschriften) | `#6B7280` | `#78716C` | `#94A3B8` |

### 2.3 Accentkleuren (6 Paletten)
Instelbaar in *Settings* en toegepast op actieve tabs, primaire knoppen, selectiekaders en focus-outlines:

| Naam | Main (`--color-accent`) | Hover (`--color-accent-hover`) | Tint Licht (`--color-accent-tint`) | Tint Donker (`--color-accent-tint`) |
| :--- | :--- | :--- | :--- | :--- |
| **Studio Blue** (standaard) | `#1D4ED8` | `#1E40AF` | `#EFF6FF` | `rgba(37, 99, 235, 0.22)` |
| **Emerald** | `#047857` | `#065F46` | `#ECFDF5` | `rgba(16, 185, 129, 0.20)` |
| **Indigo** | `#4338CA` | `#3730A3` | `#EEF2FF` | `rgba(99, 102, 241, 0.22)` |
| **Graphite** | `#334155` | `#1E293B` | `#F1F5F9` | `rgba(148, 163, 184, 0.22)` |
| **Crimson** | `#BE123C` | `#9F1239` | `#FFF1F2` | `rgba(244, 63, 94, 0.22)` |
| **Amber** | `#B45309` | `#92400E` | `#FFFBEB` | `rgba(245, 158, 11, 0.22)` |

### 2.4 Semantische Status- & Annotatiekleuren
- **Succes / Gekoppeld / Opgelost**: `#16A34A` (donkere modus `#4ADE80`)
- **Waarschuwing / Ontbrekend font / Zoektreffer**: `#D97706` / `#B45309` met lichte achtergrond `#FFFBEB` en rand `#FDE68A`
- **Gevaar / Verwijderen / Gum-preview**: `#DC2626` (donkere modus `#F87171`) met lichte achtergrond `#FEF2F2`
- **Sticky Note swatches**: `#D97706` (Amber), `#1D4ED8` (Blauw), `#16A34A` (Groen), `#DC2626` (Rood)
- **Handtekening-inkt**: `#0F172A` (Ink Black), `#1E3A8A` (Formal Navy), `#1D4ED8` (Cobalt Blue)

### 2.5 Oppervlakken, Diepte & Micro-details
- **Papier-schaduw** (`.pdf-paper-shadow`, optioneel): Twee subtiele lagen (`0 1px 2px rgba(15,23,42,0.06), 0 6px 20px rgba(15,23,42,0.08)` in licht; diepere zwarte schaduw in donker).
- **Canvas Dot Grid** (optioneel): Architecturaal puntjesraster van `1px` stippen op een `20 × 20 px` grid achter de PDF-vellen.
- **Scrollbars**: Slanke `8 px` transparante track met afgeronde pill-thumb (`.studio-scroll`).
- **Interface Density**: `Comfortable` (ruimere marges tussen pagina's en panelen) vs. `Compact` (strakkere verticale afstand voor kleinere schermen).
- **Toegankelijkheid**: Duidelijke `2px solid var(--color-accent)` focus-ring bij toetsenbordnavigatie (`:focus-visible`) en respect voor `prefers-reduced-motion`.

---

## 3. Knoppen- & Componentinventaris per Schermzone

### 3.1 Zone 1 — Top Header Bar (`h-12` / `48px`)
- **Links (Documentidentiteit)**:
  - Folio-merkicoon + naam.
  - Inline klikbare/bewerkbare **documenttitel** (bestandsnaam).
  - Compacte **Auto-save status** (*Saving…* / *Saved*).
- **Midden (6 Werkmodus-tabs)**:
  - `Edit`
  - `Annotate`
  - `Sign & Insert`
  - `Organize`
  - `Fonts` — toont een compacte teller/indicator wanneer er ontbrekende PDF-lettertypen zijn gedetecteerd.
  - `Settings`
- **Rechts (Primaire actie)**:
  - Primaire accentknop **`Export PDF`** (toont laadstatus tijdens genereren).

### 3.2 Zone 2 — Contextual Studio Toolbar (`h-11` / `44px`)
Alleen zichtbaar in `Edit`, `Annotate` en `Sign & Insert`.

- **Linker cluster**:
  - `Sidebar` toggle-knop (`PanelLeft`)
  - `Open` knop (`FolderOpen`, label verbergt onder `xl`)
  - Scheidingslijn
  - `Undo` (`Undo2`), `Redo` (`Redo2`)
  - `History` toggle (`History` + mono teller `huidige/totaal`, bijv. `4/12`)
- **Midden cluster (contextuele tool-strip, horizontaal scrollbaar op smalle schermen)**:
  - In **Edit**: `Edit Text` | `Add Text` | `Select` | `Pan`
  - In **Annotate**: `Select` | `Highlight` | `Underline` | `Strike` | `Note` | `Pen` | `Marker` | `Pencil` | `Eraser`
  - In **Sign & Insert**: `Select` | `Signature` (opent modal) | `Image` (opent filepicker) | `Rectangle` | `Rounded` | `Ellipse` | `Triangle` | `Line` | `Arrow` | `Freehand`
  - Scheidingslijn + knop **`Find`** (`Search`, label verbergt onder `md`)
- **Rechter cluster**:
  - Pagina-indicator (`1 / 3`, mono, zichtbaar vanaf `lg`)
  - Gecombineerde zoom-control: `−` | `115%` (klik reset naar 115%) | `+`
  - `Fit page width` (`Maximize2`)
  - `Right Inspector` toggle-knop (`PanelRight`)

### 3.3 Zone 3 — Left Studio Rail (`248px`, inklapbaar)
Bovenaan een 4-koloms tabbalk met icoon boven kort label:

1. **`Pages`**:
   - Scrollbare lijst met paginathumbnails (`154px` breed), sleepbaar voor herordening.
   - Onder elke thumbnail: paginanummer links + hover-acties rechts (`Rotate 90° CW`, `Duplicate`, `Delete`).
   - Vaste voettekstknop: **`Add Blank Page`**.
2. **`Notes`**:
   - 3-delige filterknop bovenaan: `All` | `Open` | `Resolved`.
   - Lijst van notitiekaarten met `Note #N · Page X`, groen vinkje indien opgelost, en 3-regels preview.
   - Lege staat met korte instructie om in *Annotate* een *Sticky Note* te plaatsen.
3. **`Fonts`**:
   - Samenvattingsregel (`X detected` · `All matched` / `N install needed`) + knop **`Upload .TTF / .OTF Font`**.
   - Kaarten per gedetecteerd font met voorbeeld in eigen font, ruwe PDF-naam + `Embedded`-label, aantal blokken (`N blk`), statusicoon, advies, 1-klik `Use <Similar>` knoppen en `Bind <Font> TTF/OTF` / `Replace TTF/OTF`.
   - Onderaan sectie `Installed Studio Fonts (N)` met verwijderknop per opgeslagen font.
4. **`Files`**:
   - Primaire knop **`Open Local PDF`** en secundaire knop **`Merge PDF into Current`**.
   - Sectie **`Sample PDFs`**: 3 klikbare kaarten met titel, categorie en paginatelling.
   - Sectie **`Auto-Saved Drafts (N)`**: klikbare conceptkaarten met titel, paginatelling, aantal bewerkingen en hover-prullenbak (verborgen bij het actieve document).

### 3.4 Zone 4 — Center Document Stage & Zwevende Overlays
- **Document-vellen**: Verticaal gestapelde witte pagina's met optionele slagschaduw en optioneel bijschrift onder elke pagina (`Page N · 612 × 792 pt`).
- **Zwevende Tekst-actiebalk**: Verschijnt direct boven een geselecteerd tekstblok met `Edit text`, `Revert to Original` (indien van toepassing), `Duplicate`, en `Clear` / `Delete`.
- **Zwevende Sticky Note Popover**: Opent naast de geselecteerde notitiepin met kleurbolletjes, tekstvak, *Resolve*-vinkje en verwijderknop.
- **Zwevende Find & Replace balk** (`336px`, rechtsboven): Zoekrij (`input`, `Aa`, `↑`, `↓`) + vervangrij (`input`, `Replace`, `All`) + teller & sluitknop.
- **Zwevende History Timeline** (`268px`, linksonder, semi-transparant glas-effect `backdrop-blur-md`):
  - Header met titel, positieteller, `Undo`, `Redo`, inklap-pijl en sluitkruis.
  - Ingeklapt: toont enkel de huidige stapnaam + `Ctrl+Z` hint.
  - Uitgeklapt: scrollbare lijst (max `212px` hoog) met genummerde klikbare stappen, detailtekst en relatieve tijd (`Now`, `12s ago`, `3m ago`), plus footer met sneltoets-hint en **`Origin`**-knop.
- **Contextuele Plaatsingsbanners** (bovenaan het canvas):
  - Bij geplaatste *Handtekening* / *Afbeelding*: instructiebalk *"Click anywhere on a page to place…"* + `Cancel`-knop.
  - Bij actieve *Pipet (Eyedropper)*: live kleurvoorbeeld + instructie + `Cancel`-knop.
- **Globale Drag & Drop Overlay**: Verschijnt over het volledige venster zodra een bestand wordt binnengesleept.
- **Toast-meldingen**: Korte niet-blokkerende bevestigingen/foutmeldingen (bijv. na export, opslaan of font-installatie).

### 3.5 Zone 5 — Right Dock (`Format` & `Assistant`, inklapbaar)
Bovenaan een 2-tab schakelaar: **`Format`** | **`Assistant`**.

- **Tab `Format` (`FormatInspector`)**:
  - **Bij geselecteerd Tekstblok**: Lettertype-dropdown, grootte-stapper, stijlknoppen (`B I U S`), Optical Stroke Thickness slider, Ink Color met inklapbaar HSV-kleurenwiel + Pipet, Uitlijning (4 knoppen), Regelafstand, Letterspatiëring, Background Match (`Auto` / `None` / `Custom`), `X/Y/W/H` uitlezing.
  - **Bij actieve tekentool of geselecteerde Annotatie/Vorm/Afbeelding/Notitie**: Kleurkiezer, lijndikte-slider, vulkleur (bij vormen), transparantie-slider, gum-straal (bij `Eraser`), notitietekst & resolve-status (bij `Note`), verwijderknop.
  - **Zonder selectie**: Document- en pagina-samenvatting (afmetingen, aantal tekstblokken/annotaties) en snelle hints.
- **Tab `Assistant` (`AssistantPanel`)**:
  - **Niet gekoppeld**: Duidelijke uitlegkaart met primaire knop **`Connect OpenRouter via OAuth`**.
  - **Gekoppeld**:
    - Doorzoekbare **Model-dropdown** (toont geselecteerd model, zoekveld, *Most Used* en *All Models* met contextgrootte en prijs per 1M tokens).
    - **Target Scope** keuzeknoppen: `Block` | `Page N` | `Full PDF`.
    - **Quick Presets** (2×2 raster): `Summarize`, `Proofread`, `Make Concise`, `Formal Tone`.
    - **Prompt-invoerveld** met actieknoppen **`Propose Edits`** en **`Summarize / Ask`**.
    - **Resultaatgebied**:
      - Samenvattingskaart met `Copy` en `Pin as Sticky Note`.
      - Lijst met **Diff-voorstelkaarten** (rood doorgestreepte *Before* vs. groen gemarkeerde *After*, reden, klikbare `Page N` badge, knoppen `Apply` en `Dismiss`) + kopknop **`Apply All (N)`**.

### 3.6 Zone 6 — Fullscreen Workspaces & Modals
- **Organize Pages**: Bovenbalk met paginateller, `Select all`/`Clear selection`, `Insert Blank`, `Merge PDF` en conditionele batch-knoppen (`Rotate 90°`, `Extract (N)`, `Delete`), boven een 2–5 koloms sleepbaar paginaraster met kaart-acties (`CCW`, `CW`, `Duplicate`, `Delete`, `Edit page`).
- **Fonts / Hybrid Font Forge**:
  - Bovenbalk met algemene acties (*Upload .TTF/.OTF*, *Load Custom-Font Demo PDF*, *Open Local PDF*, *Back to Editor*).
  - Linkerkolom/overzicht met alle gedetecteerde documentfonts + opgeslagen Studio/Hybrid fonts.
  - Hoofdwerkruimte voor het geselecteerde font:
    - Stijltabs (`Regular`, `Bold`, `Italic`, `Bold Italic`) met aantal tekens en gemeten stamdikte.
    - Actieknoppen: *Extract Glyphs*, *Derive Regular from Bold/Italic*, *Synthesize Missing with AI* (met eigen modelkiezer + voortgangsbalk + *Stop*-knop), *Save & Activate in Editor*, *Download .OTF* (huidige stijl of alle stijlen).
    - Live **Type Tester** met bewerkbare voorbeeldtekst, fontgrootte en **Vector Stroke Thickness** slider (`-20u` tot `+40u`).
    - **Karaktermatrix** met filterknoppen (`All`, `Missing`, `A–Z`, `a–z`, `0–9`, `Signs`) en per cel een visuele vector-glyph, herkomstindicator (PDF / AI / Missing) en knop om een los teken opnieuw te genereren.
- **Settings Workspace**: Gecentreerde enkele kolom (`max-w-3xl`) met 4 overzichtelijke kaarten (*Appearance & Look*, *Editor, Zoom & History*, *OpenRouter API Connection*, *Browser Storage & Defaults*) en een `Back to Editor`-knop rechtsboven.
- **Signature Studio Modal** (`max-w-[540px]` met dim-backdrop): Header + 3-tab schakelaar (`Draw` | `Type` | `Upload`) + werkgebied + sectie `Saved Signatures` + footer (`Cancel`, `Save & Place Signature`).

---

## 4. Gebruikersnavigatie & Kern-flows

### Flow 1 — Document openen en verkennen
1. Gebruiker opent app → laatste concept (of *Q3 Enterprise Cloud Proposal*) verschijnt direct in `Edit`-modus op `115%` zoom (of ingestelde startzoom).
2. Nieuw bestand openen gebeurt via slepen op het venster, de `Open`-knop in de toolbar, of *Files*-tab in de linkerzijbalk.
3. Navigeren door een meerpaginadocument gebeurt door verticaal te scrollen op de stage, te klikken op een thumbnail in de *Pages*-zijbalk, of te springen via *Notes* / *Find & Replace*.

### Flow 2 — Bestaande PDF-tekst bewerken & opmaken
1. In `Edit`-modus staat `Edit Text` actief; hoveren over tekst op de pagina toont subtiele kaders (indien ingeschakeld in Settings).
2. Enkele klik selecteert het tekstblok en opent de zwevende actiebalk + vult het rechter `Format`-paneel; dubbelklik start direct inline typen met live reflow.
3. Gebruiker past kleur (evt. via de Pipet op de pagina), lettertype, dikte of achtergrondmatch aan in het rechterpaneel.
4. Klikken naast het blok commit één Undo-stap en triggert na de ingestelde vertraging een stille auto-save.

### Flow 3 — Markeren, notities toevoegen en gummen
1. Gebruiker kiest modus `Annotate` in de bovenbalk → toolbar schakelt direct naar markeer- en tekentools.
2. Met `Highlight`, `Pen` of `Marker` tekent de gebruiker direct op de pagina; kleuropties en dikte staan live in het rechter `Format`-paneel.
3. Met `Note` klikt de gebruiker een positie aan → nieuwe genummerde pin verschijnt en opent de tekst-popover.
4. Foutje getekend? `Eraser` kiezen, over de ongewenste lijnen slepen (ze lichten rood op) en loslaten om alles in één keer te wissen.

### Flow 4 — Handtekening maken en plaatsen
1. Gebruiker kiest modus `Sign & Insert` → klikt `Signature` → *Signature Studio* opent.
2. Gebruiker tekent, typt of uploadt een handtekening (of klikt op een eerder opgeslagen exemplaar) en klikt `Save & Place Signature`.
3. Modal sluit, een plaatsingsbanner verschijnt bovenaan het canvas → één klik op de gewenste plek plaatst de bijgesneden handtekening, waarna deze direct versleept of (met behoud van verhouding) geschaald kan worden.

### Flow 5 — Ontbrekend PDF-font herstellen via Hybrid Font Forge
1. Een oranje badge op de `Fonts`-tab in de bovenbalk signaleert ontbrekende lettertypen.
2. Gebruiker opent `Fonts` → kiest het ontbrekende font → ziet de geëxtraheerde vector-glyphs uit de PDF-subset en welke tekens ontbreken.
3. Gebruiker klikt op AI-synthese om ontbrekende tekens bij te genereren, test het resultaat live in de Type Tester (optioneel met dikte-slider) en klikt op activeren/opslaan.
4. Gebruiker klikt `Back to Editor` (of `Edit`-tab) → het hele document en nieuwe tekstbewerkingen gebruiken direct het gereconstrueerde `.otf`-font, ook bij uiteindelijke PDF-export.

### Flow 6 — AI-bewerking met Diff-controle
1. Gebruiker opent het rechterpaneel → tab `Assistant` (koppelt eenmalig via OpenRouter OAuth indien nodig).
2. Kiest scope (`Block`, `Page N` of `Full PDF`), klikt een preset (bijv. *Proofread*) of typt een instructie en klikt `Propose Edits`.
3. Voorstellen verschijnen als Before/After-kaarten; hoveren wijst het doelblok aan op de pagina. Gebruiker past ze per stuk of via `Apply All` toe (volledig omkeerbaar met `Ctrl+Z`).

### Flow 7 — Pagina's organiseren & definitief exporteren
1. Gebruiker opent `Organize`, versleept pagina's, roteert of voegt een tweede PDF samen, of vinkt specifieke pagina's aan en klikt `Extract (N)`.
2. Tot slot klikt de gebruiker vanuit elke willekeurige modus op **`Export PDF`** rechtsboven om het uiteindelijke vector-PDF-bestand op te slaan.
