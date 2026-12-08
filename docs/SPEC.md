# SPEC.md — Functionele Specificatie (Folio — Precision PDF Studio)

Dit document beschrijft alle **actief werkende functies** van de huidige applicatie (*Folio — Precision PDF Studio*), bedoeld als functionele blauwdruk voor de herbouw in **Go + Wails (V2)**. Dode, onafgemaakte of ongebruikte code uit de huidige repository is bewust buiten beschouwing gelaten.

---

## 1. Overzicht van de Applicatie

Folio is een desktop-georiënteerde PDF-editor met zes hoofdwerkmodi:

1. **Edit** — Directe inline tekstbewerking met reflow, nieuwe tekstvakken, opmaakinspector en kleurenpipet.
2. **Annotate** — Markeren, onderstrepen, doorhalen, genummerde plaknotities, vrij tekenen (pen/stift/potlood) en een interactieve gum.
3. **Sign & Insert** — Handtekeningen maken/opslaan/plaatsen, afbeeldingen invoegen en vectorvormen (rechthoek, afgeronde rechthoek, ellips, driehoek, lijn, pijl, vrije hand) tekenen.
4. **Organize** — Pagina's sorteren, roteren, dupliceren, verwijderen, invoegen, samenvoegen en extraheren naar een losse PDF.
5. **Fonts (Font Audit & Hybrid Font Forge)** — Diepe analyse van PDF-lettertypen, slimme substitutie, uploaden van `.ttf`/`.otf` bestanden en het extraheren + met AI aanvullen van ontbrekende tekens uit ingesloten PDF-fontsubsets tot een volledig `.otf` lettertype.
6. **Settings** — Uiterlijk (thema's, accentkleuren, dichtheid, canvas-opties), editor-/zoom-/geschiedenisvoorkeuren, OpenRouter OAuth-koppeling en lokaal opslagbeheer.

Daarnaast biedt de app een **AI Document Assistant** (via OpenRouter), **Zoeken & Vervangen**, en een klikbare **Undo/Redo-geschiedenistijdlijn**.

---

## 2. Bestandsacties, Documentbeheer & Opslag

### 2.1 Opstartgedrag
- Bij opstarten laadt de applicatie automatisch:
  1. De gebruikersinstellingen en opgeslagen OpenRouter-sessie-/modelvoorkeuren.
  2. Alle lokaal opgeslagen handtekeningen.
  3. Alle lokaal opgeslagen custom en Hybrid lettertypen (en registreert deze direct als bruikbare lettertypen in de UI).
  4. Het **meest recent bewerkte concept** uit de lokale opslag.
- Bestaat er nog geen opgeslagen concept, dan genereert en opent de app automatisch het eerste ingebouwde voorbeelddocument (*Q3 Enterprise Cloud Proposal*, 3 pagina's).

### 2.2 Bestanden Openen & Samenvoegen
- **Lokaal PDF openen**:
  - Beschikbaar via de knop *Open* in de toolbar, *Open Local PDF* in de zijbalk (*Files*-tab) en in de *Fonts*-werkruimte.
  - **Globale Drag & Drop**: Een `.pdf`-bestand op elk willekeurig deel van het venster slepen opent direct het document (met een full-screen drop-overlay als visuele feedback).
  - Bestanden worden gevalideerd op `.pdf`-extensie of `application/pdf` MIME-type.
- **PDF samenvoegen (Merge PDF)**:
  - Beschikbaar in de *Files*-tab van de linkerzijbalk en in de *Organize*-modus.
  - Voegt alle pagina's van een tweede lokaal PDF-bestand toe aan het einde van het huidige document zonder bestaande pagina's of bewerkingen kwijt te raken.
  - De oorspronkelijke PDF-bytes worden als extra bron (`sources[sourceId]`) naast het bestaande document opgeslagen zodat vector-export voor alle bronpagina's intact blijft.
  - Wordt als één stap vastgelegd in de Undo-geschiedenis.

### 2.3 Ingebouwde Voorbeelddocumenten
De app kan vier echte, procedureel opgebouwde PDF's genereren om direct mee te werken of te testen:
1. **Q3 Enterprise Cloud Proposal** (3 pagina's, categorie *Proposal*)
2. **Master Services Agreement** (2 pagina's, categorie *Legal*)
3. **Atlas Studio Design Specification** (2 pagina's, categorie *Design*)
4. **Meridian Brand Guidelines** (1 pagina, beschikbaar in de *Fonts*-werkruimte via de demoknop) — bevat een echt ingesloten subset-OpenType-lettertype (`MeridianBrand`) met 39 vector-glyphs en 53 ontbrekende tekens, bedoeld om de Hybrid Font Forge direct te demonstreren.

### 2.4 Bestandsnaam, Auto-Save & Conceptbeheer
- **Inline hernoemen**: Klikken op de bestandsnaam in de bovenbalk maakt het veld direct bewerkbaar; de naam wordt automatisch bijgewerkt en gebruikt bij export.
- **Automatisch opslaan (Auto-Save)**:
  - Elke wijziging aan het document (pagina's, tekst, overlays, titel) wordt met een instelbare vertraging (`0.6s`, `2s` of `5s`) automatisch lokaal opgeslagen inclusief de ruwe bron-PDF-bytes.
  - In de bovenbalk verschijnt een subtiele statusindicator (*Saving…* / *Saved*).
- **Concepten beheren (*Files*-tab)**:
  - Toont alle opgeslagen concepten met titel, aantal pagina's en aantal bewerkingen.
  - Gebruikers kunnen met één klik wisselen tussen opgeslagen concepten of niet-actieve concepten verwijderen.

### 2.5 Exporteren van PDF's
- **Export Final PDF** (primaire knop rechtsboven):
  - Bouwt een volwaardige, selecteerbare **vector-PDF** (geen platgeslagen bitmap) op basis van de oorspronkelijke PDF-bronpagina's en alle bewerkingen.
  - **Behoud van originele lagen**: Ongewijzigde pagina's en achtergronden blijven originele PDF-vectoren; rotaties worden correct ingebakken.
  - **Gewijzigde & nieuwe tekst**:
    - Oorspronkelijke tekstregels die gewijzigd of leeggemaakt zijn, worden afgedekt met een achtergrondmasker (automatisch bemonsterd uit de pagina of handmatig gekozen) en opnieuw als selecteerbare vectortekst getekend.
    - Ondersteunt standaard PDF-fonts, geüploade `.ttf`/`.otf` bestanden en gegenereerde Hybrid `.otf` fonts (echt ingesloten in de PDF).
    - Ondersteunt vet, cursief, onderstrepen, doorhalen, uitlijning (links, gecentreerd, rechts, uitvullen), regelafstand, letterspatiëring en *Optical Stroke Thickness* (vector-omlijning).
  - **Overlays**: Exporteert markeringen (highlight, underline, strikethrough), vrije-hand inkt/stift/potlood-paden, vectorvormen (incl. pijlpunten en afgeronde hoeken), geplaatste afbeeldingen/handtekeningen (PNG/JPG) en genummerde plaknotities (visuele badge + tekstlabel).
  - Bestandsnaam bij export: `<huidige bestandsnaam>.pdf`.
- **Extract Selected Pages** (in *Organize*-modus):
  - Exporteert uitsluitend de aangevinkte pagina's inclusief alle daarop gemaakte bewerkingen als een nieuw zelfstandig PDF-bestand met de naam `<titel> (extracted Np).pdf`.

---

## 3. Werkmodi en Tools in Detail

### 3.1 Modus: Edit (Inline Tekstbewerking)
**Tools in de toolbar:** `Edit Text` | `Add Text` | `Select` | `Pan`

- **Automatische tekstextractie**:
  - Bij het openen, samenvoegen of roteren van een PDF worden alle tekstsegmenten uit de PDF geanalyseerd en samengevoegd tot logische, bewerkbare tekstblokken (koppen, alinea's, opsommingen en losse tabelcellen), inclusief lettertype, grootte, vet/cursief, regelafstand, uitlijning en regelposities.
- **Automatische kleurdetectie**:
  - Zodra een pagina is gerenderd, bemonstert de engine de pixels rondom en binnenin elk origineel tekstblok om automatisch de echte **achtergrondkleur** (voor naadloze maskering op gekleurde balken of tabellen) en echte **tekstkleur** (inkt) te bepalen.
- **Inline WYSIWYG bewerken (`Edit Text`)**:
  - Klik op een tekstblok om het te selecteren; dubbelklik (of klik *Edit text* in de zwevende actiebalk) om direct op het papier te typen.
  - Het tekstveld groeit automatisch in hoogte mee bij reflow; `Escape` of buiten het blok klikken sluit de bewerking af en maakt één Undo-stap.
  - Slepen verplaatst het blok; via de grepen (`links`, `rechts`, `rechtsonder`) kan de breedte worden aangepast zodat alinea's vloeiend herverdelen (reflow).
- **Nieuwe tekst toevoegen (`Add Text`)**:
  - Klik ergens op de pagina (maakt standaard een vak van minimaal `220 × 32 pt`) of sleep een kader op maat; de cursor springt direct in bewerkingsmodus.
- **Zwevende actiebalk boven geselecteerd tekstblok**:
  - `Edit text` — start direct inline typen.
  - `Revert to Original` — alleen zichtbaar bij gewijzigde originele PDF-blokken; herstelt exact de oorspronkelijke tekst, positie en opmaak.
  - `Duplicate` — dupliceert het tekstblok licht verschoven op dezelfde pagina.
  - `Clear` (voor originele blokken) / `Delete` (voor zelf-toegevoegde blokken) — verbergt het origineel door de tekst te legen (met behoud van de maskering) of verwijdert een nieuw blok volledig.
- **Opmaakinspector (Rechterpaneel — tab `Format`)**:
  - **Lettertype**: Keuzelijst gegroepeerd in *Document Original*, *Recommended Similar*, *Installed Studio / Hybrid Fonts* en *Standard PDF Fonts* (Sans, Serif, Mono).
  - **Grootte**: `6 pt` t/m `144 pt` (direct typen of `-` / `+` stappen).
  - **Stijlknoppen**: Vet (`B`), Cursief (`I`), Onderstreept (`U`), Doorgehaald (`S`).
  - **Optical Stroke Thickness**: Schuifregelaar van `0` tot `1.5 pt` om een lettertype subtiel voller/vetter te laten ogen (zowel op canvas als in de geëxporteerde PDF).
  - **Tekstkleur**: Volledige HSV-kleurenwielkiezer met helderheidsschuif, HEX- en RGB-invoer, recente kleuren, systeemkleurenkiezer en een **Pipet (Eyedropper)** waarmee direct elke kleur van de PDF-pagina kan worden geprikt.
  - **Uitlijning**: Links, Gecentreerd, Rechts, Uitvullen (`Justify`).
  - **Regelafstand (Line Height)**: `1.0×` t/m `2.2×`.
  - **Letterspatiëring (Letter Spacing)**: `-1 pt` t/m `+6 pt`.
  - **Background Match**: `Auto` (automatisch bemonsterde paginakleur), `None` (transparant) of `Custom` (eigen vulkleur + pipet).
  - **Geometrie-uitlezing**: Exacte `X`, `Y`, `W` en `H` in PDF-punten (`pt`).
- **Pan-tool (`Pan`)**: Sleep het gehele canvas met de handcursor om comfortabel te scrollen bij hoge zoomniveaus.

### 3.2 Modus: Annotate (Markeren, Notities, Tekenen & Gum)
**Tools in de toolbar:** `Select` | `Highlight` | `Underline` | `Strike` | `Note` | `Pen` | `Marker` | `Pencil` | `Eraser`

- **Tekstmarkeringen (`Highlight`, `Underline`, `Strike`)**:
  - Sleep een gebied op de pagina om een markering te plaatsen.
  - `Highlight` gebruikt *multiply*-overvloeiing met `0.36` transparantie zodat de onderliggende tekst haarscherp leesbaar blijft.
- **Plaknotities (`Note`)**:
  - Klik ergens op een pagina om een genummerde notitiepin (`#1`, `#2`, …) te plaatsen; de nummering loopt wereldwijd door over alle pagina's.
  - Opent een zwevende notitie-popover met tekstveld, auteursnaam (uit instellingen), kleurkeuze (4 vaste kleuren: Amber `#D97706`, Blauw `#1D4ED8`, Groen `#16A34A`, Rood `#DC2626`), knop om als *Resolved* te markeren en verwijderen.
  - Alle notities staan gebundeld in de linkerzijbalk (*Notes*-tab) met filter **All / Open / Resolved**; klikken springt direct naar de juiste pagina en opent de notitie.
- **Vrije-hand tekentools**:
  - **Pen (`ink`)**: Scherpe inktlijn, instelbare kleur en lijndikte.
  - **Marker (`marker`)**: Brede markeerstift met vierkante uiteinden, *multiply*-blendmode, instelbare dikte (`4–28 pt`) en transparantie (`15%–85%`).
  - **Pencil (`pencil`)**: Fijn potlood (`0.5–4 pt`, `0.82` opacity) voor schetsen en kleine aantekeningen.
- **Interactieve Gum (`Eraser`)**:
  - Toont een live gestippelde rode cirkel op de pagina met instelbare straal (`6–40 pt`) in de inspector.
  - Slepen over inktlijnen, markeringen of vormen licht de geraakte objecten rood op; bij het loslaten van de muisknop worden ze allemaal tegelijk verwijderd (één Undo-stap).
- **Bewerken van bestaande annotaties**:
  - Via `Select` kan elke annotatie worden geselecteerd, versleept, verkleind/vergroot (hoekgreep rechtsonder) en in het rechterpaneel worden aangepast (kleur, dikte, transparantie, vulling, notitietekst of verwijderen).

### 3.3 Modus: Sign & Insert (Handtekeningen, Afbeeldingen & Vormen)
**Tools in de toolbar:** `Select` | `Signature` | `Image` | `Rectangle` | `Rounded` | `Ellipse` | `Triangle` | `Line` | `Arrow` | `Freehand`

- **Signature Studio (`Signature`)**:
  - Opent een modale studio met 3 tabbladen:
    1. **Draw**: Tekenpad met muis/trackpad, 3 inktkleuren (*Ink Black* `#0F172A`, *Formal Navy* `#1E3A8A`, *Cobalt Blue* `#1D4ED8`), 3 lijndiktes (*Fine*, *Medium*, *Bold*), *Clear pad*-knop en automatische bijsnijding van transparante randen.
    2. **Type**: Typ een naam en kies uit 3 lettertypestijlen (*Fluid Script* / Caveat, *Editorial Italic* / Playfair Display, *Modern Sans* / DM Sans) in de gekozen inktkleur; wordt naar een bijgesneden PNG gerenderd.
    3. **Upload**: Upload een bestaande PNG-, JPG- of WebP-handtekening (met live preview).
  - **Opgeslagen handtekeningen**: Elke gemaakte handtekening wordt lokaal opgeslagen en verschijnt onderaan de modal voor 1-klik hergebruik of verwijderen.
  - Na bevestigen schakelt de editor naar plaatsingsmodus (met banner bovenaan): klik ergens op een pagina om de handtekening te plaatsen.
- **Afbeeldingen invoegen (`Image`)**:
  - Opent bestandskiezer voor PNG, JPG of WebP. Na selectie toont een banner de plaatsingsmodus; één klik op de gewenste pagina plaatst de afbeelding op de juiste beeldverhouding.
  - Zowel afbeeldingen als handtekeningen zijn te verplaatsen, te vergroten/verkleinen via de `nw`- en `se`-hoekgrepen (standaard met behoud van beeldverhouding; `Shift` heft dit op) en in transparantie aan te passen.
- **Vectorvormen (`Rectangle`, `Rounded`, `Ellipse`, `Triangle`, `Line`, `Arrow`) & `Freehand`**:
  - Sleep op de pagina om de vorm te tekenen; houd `Shift` ingedrukt bij rechthoek/afgeronde rechthoek/ellips/driehoek voor een perfecte `1:1`-verhouding.
  - `Rounded` gebruikt vaste afgeronde hoeken (`rx = 8`). `Arrow` tekent automatisch een berekende pijlpunt aan het eindpunt.
  - In de inspector zijn lijnkleur, vulkleur (inclusief *None*), lijndikte en transparantie achteraf aanpasbaar.

### 3.4 Modus: Organize (Paginabeheer)
- Full-screen overzicht met een responsive 2- tot 5-koloms raster van paginathumbnails.
- **Acties in de bovenbalk**:
  - `Select all` / `Clear selection` (multi-selectie via checkboxes op elke kaart).
  - `Insert Blank` — voegt een lege US Letter-pagina (`612 × 792 pt`) toe.
  - `Merge PDF` — voegt een ander PDF-bestand toe aan het huidige document.
  - **Bij geselecteerde pagina's**: `Rotate 90°` (CW), `Extract (N)` (exporteert selectie als losse PDF), `Delete` (geblokkeerd als alle pagina's zijn geselecteerd; er moet altijd minimaal 1 pagina overblijven).
- **Acties per paginakaart**:
  - **Drag & Drop** om pagina's van volgorde te wisselen (werkt ook in de *Pages*-tab van de linkerzijbalk).
  - `Rotate 90° CCW`, `Rotate 90° CW`, `Duplicate page`, `Delete page`.
  - Dubbelklik op de thumbnail of klik `Edit page` om direct terug naar de *Edit*-modus op die specifieke pagina te springen.
- **Slimme rotatie**: Bij roteren worden paginabreedte en -hoogte omgewisseld en worden de originele PDF-tekstblokken voor de nieuwe oriëntatie opnieuw geëxtraheerd, terwijl zelf-toegevoegde tekstblokken behouden blijven.

### 3.5 Modus: Fonts (Font Audit & Hybrid Font Forge)
Beschikbaar als volledige werkruimte (*Fonts*-tab in de bovenbalk) en compact in de linkerzijbalk (*Fonts*-tab).

#### A. Diepe Fontinspectie & 4-laags Resolutie
Voor elk lettertype in de PDF analyseert Folio de binaire PDF-structuur (inclusief overgeërfde bronnen, Form XObjects, Type0-descendants en embedded OpenType `name`-tabellen om cryptische namen zoals `CIDFont+F1` of `g_d0_f1` te herleiden naar de echte fontnaam) en deelt elk font in op 4 niveaus:
1. **Custom / Hybrid**: Een door de gebruiker geüploade `.ttf`/`.otf` of met de Hybrid Font Forge opgebouwde fontfamilie (met gewicht- en cursief-herkenning).
2. **Standard 14**: Standaard PDF-kernlettertypen (Helvetica, Times, Courier, enz.).
3. **Web / Google Fonts**: Meer dan 100 bekende lettertypen worden automatisch herkend en direct ingeladen.
4. **Lokaal / Ontbrekend**:
   - Controleert of het lettertype lokaal op het systeem aanwezig is (via glyph-breedtemeting).
   - Zo niet, dan wordt het gemarkeerd als *Missing* (met waarschuwingsbadge in de bovenbalk) en toont de app direct **aanbevolen visueel vergelijkbare alternatieven** (database van 90+ commerciële/Office/Apple/Adobe/LaTeX-fonts + classificatie op font-descriptor) die met 1 klik kunnen worden toegepast, of de optie om een `.ttf`/`.otf` bestand te koppelen.

#### B. Hybrid Font Retrieval & AI Glyph Forge
Wanneer een PDF een zeldzaam of commercieel lettertype **gedeeltelijk ingesloten (subset)** bevat, kan Folio dat lettertype ter plekke reconstrueren:
1. **Vector-extractie uit de PDF**:
   - Extraheert alle aanwezige tekens (basis ASCII + uitgebreide Latijnse tekens met accenten zoals `é, è, à, ç, ü, €`) rechtstreeks als schaalbare vectorpaden uit de PDF-binary via meerdere analyselagen (PDF.js outline-extractie, `opentype.js` op gerepareerde fontdata, Type 3 `charProcs` en `pdf-lib` indirecte font-inspectie met `/ToUnicode` en `/Encoding /Differences`).
2. **Strikte stijlscheiding (Regular / Bold / Italic / Bold Italic)**:
   - Scheidt stijlen zowel op metadata als op geometrische meting (stamdikte en hellingshoek), zodat vette koppen de normale Regular-tekens niet vervuilen.
   - Biedt een 1-klik actie **Derive Regular from Bold/Italic** om een rechte/lichtere Regular-variant af te leiden wanneer het document alleen vette of cursieve tekst bevat.
3. **AI Missing-Glyph Synthesizer (via OpenRouter)**:
   - Synthetiseert ontbrekende tekens uit de doeltekenreeks (A–Z, a–z, 0–9, leestekens) in batches van 14 tekens, afgestemd op de gemeten metrische waarden (ascender, descender, cap-height, x-height, stamdikte en doelstijl) van de geëxtraheerde PDF-tekens.
   - Ondersteunt tussentijds **Stoppen/Annuleren**, een eigen modelkeuze voor glyph-synthese en het **per individueel teken opnieuw genereren**.
4. **Inspectie, Live Type-Tester & Dikte-afstelling**:
   - Karaktermatrix met filters (`All`, `Missing`, `A–Z`, `a–z`, `0–9`, `Signs`) waarin de herkomst per teken zichtbaar is (uit PDF vs. AI vs. ontbrekend).
   - Live tekst-testveld dat de vers gecompileerde `.otf` direct rendert.
   - **Vector Stroke Thickness slider** (`-20u` tot `+40u`) om de echte vectorcontouren dunner of dikker te maken vóór compilatie.
5. **Compilatie, Opslag & Export**:
   - Compileert een complete multi-weight OpenType-familie (`Regular 400`, `Bold 700`, `Italic`, `Bold Italic`) met echte OS/2-tabellen; ontbrekende tekens in nevenstijlen worden automatisch afgeleid via gekalibreerde verdikking of `11.3°` obliquing.
   - Slaat de familie lokaal op zodat deze onmiddellijk als echt lettertype werkt in de PDF-editor én bij PDF-export wordt ingesloten.
   - Downloaden als losse `.otf` per stijl of de volledige familie.
   - Eerder opgeslagen custom/Hybrid fonts kunnen later opnieuw worden geopend, geïnspecteerd, getest en gedownload in de *Fonts*-werkruimte.

### 3.6 Modus: Settings (Instellingen)
- **Appearance & Look**:
  - Thema: `Light Studio`, `Warm Paper`, `Dark Slate`.
  - Accentkleur: `Studio Blue`, `Emerald`, `Indigo`, `Graphite`, `Crimson`, `Amber`.
  - Interface Density: `Comfortable`, `Compact`.
  - Schakelaars: `Canvas Dot Grid`, `Page Paper Shadows`, `Page Dimension Captions`, `Text Block Hover Outlines`.
- **Editor, Zoom & History**:
  - `Default Startup Zoom`: `75%`, `100%`, `115%`, `125%`, `150%`, `Fit Page Width`.
  - `Zoom Button Step`: `10%`, `15%`, `25%`.
  - `Max Undo History Steps`: `25`, `50`, `80`, `100`.
  - `Auto-Save Interval`: `0.6s`, `2s`, `5s`.
  - `Default Reviewer Name` (voor nieuwe Sticky Notes).
  - `Show On-Screen History Panel` aan/uit.
- **OpenRouter API Connection**:
  - Status (*Connected via Saved OAuth*, *Connected via Environment* of *Not Connected*), knop *Connect OpenRouter via OAuth* / *Disconnect Saved OAuth*, standaard AI-model kiezen en weergave van de actieve OAuth Callback URL.
- **Storage & Defaults**:
  - Overzicht van het aantal opgeslagen concepten, fontbestanden en handtekeningen.
  - `Reset Defaults` herstelt alle voorkeuren naar de standaardwaarden zonder PDF's, fonts of handtekeningen te verwijderen.

---

## 4. Dwarsdoorsnijdende Functies

### 4.1 Zoeken & Vervangen (Find & Replace)
- Te openen via de knop `Find` in de toolbar of `Ctrl/Cmd + F`.
- Zwevende balk rechtsboven op het canvas met:
  - Zoekveld + `Aa`-knop (hoofdlettergevoelig) + matchteller (`X of Y` of `0 matches`) + knoppen *Vorige* / *Volgende*.
  - Vervangveld + knop `Replace` (vervangt actieve treffer) + knop `All` (vervangt alle treffers in het hele document in één Undo-stap).
- Springt en scrolt automatisch naar de pagina van de actieve treffer en markeert treffers op het canvas (amber voor overige treffers, accentblauw voor de actieve treffer).

### 4.2 AI Document Assistant (Rechterpaneel — tab `Assistant`)
- Werkt exclusief via **OpenRouter** (OAuth PKCE-login of een via omgevingsvariabele ingestelde server-sleutel).
- **Doorzoekbare live modelkiezer**: Haalt de actuele OpenRouter-modelcatalogus op (30 minuten cache), toont aanbevolen modellen + volledige catalogus met contextlengte en prijs per miljoen tokens, en laat handmatig een custom model-slug typen.
- **Scope-selectie**:
  - `Block` (alleen het geselecteerde tekstblok)
  - `Page N` (de huidige zichtbare pagina)
  - `Full PDF` (het volledige document)
- **Snelle acties & vrije prompt**:
  - Presets: `Summarize`, `Proofread`, `Make Concise`, `Formal Tone`.
  - Vrij invoerveld met keuze uit `Propose Edits` (gestructureerde tekstvoorstellen) of `Summarize / Ask` (samenvatting / vraag-antwoord).
- **Review-workflow voor voorstellen**:
  - Bewerkingen worden nooit blind doorgevoerd, maar getoond als **Before / After diff-kaarten**.
  - Hoveren over een kaart licht het doelblok live op op de PDF-pagina; klikken op het paginalabel scrolt en focust direct op dat blok.
  - Elke wijziging is individueel te accepteren (`Apply`) of af te wijzen (`Dismiss`), of in één keer met `Apply All` (één Undo-stap).
  - Samenvattingen bieden een `Copy`-knop en `Pin as Sticky Note` (plaatst de samenvatting als plaknotitie op de huidige pagina).

### 4.3 Geschiedenistijdlijn (Undo / Redo History Panel)
- Zwevend paneel linksonder op het canvas, volledig gesynchroniseerd met `Ctrl/Cmd + Z` en `Ctrl/Cmd + Shift + Z` / `Ctrl/Cmd + Y`.
- Elke bewerking krijgt een duidelijke naam en relatieve tijd (bijv. *Opened document*, *Edited text*, *Styled text*, *Moved text*, *Added text box*, *Deleted text*, *Reverted text block*, *Drew pen/marker/pencil stroke*, *Added rectangle*, *Erased N items*, *Applied N AI edits*, *Merged N pages*).
- **Tijdreizen**: Klikken op een willekeurige regel in de lijst springt direct naar die staat (toekomstige stappen worden gedimd weergegeven totdat een nieuwe actie ze overschrijft).
- Bevat een knop `Origin` (spring terug naar stap 0), inklappen/uitklappen en sluiten/tonen via de toolbar of Instellingen.

---

## 5. Volledig Overzicht van Sneltoetsen & Muisinteracties

### 5.1 Algemene Sneltoetsen
| Sneltoets | Context | Actie |
| :--- | :--- | :--- |
| `Ctrl + F` / `Cmd + F` | Overal in de app | Opent/focust de *Find & Replace*-balk |
| `Ctrl + Z` / `Cmd + Z` | Buiten tekstinvoerveld | Ongedaan maken (Undo) |
| `Ctrl + Shift + Z` / `Cmd + Shift + Z` | Buiten tekstinvoerveld | Opnieuw uitvoeren (Redo) |
| `Ctrl + Y` / `Cmd + Y` | Buiten tekstinvoerveld | Opnieuw uitvoeren (Redo) |
| `Ctrl + +` of `Ctrl + =` (`Cmd`) | Overal | Inzoomen met ingestelde `zoomStep` (max `250%`) |
| `Ctrl + -` (`Cmd + -`) | Overal | Uitzoomen met ingestelde `zoomStep` (min `40%`) |
| `Ctrl + 0` (`Cmd + 0`) | Buiten tekstinvoerveld | Zoom resetten naar `115%` |
| `Ctrl + Scrollwiel` (`Cmd + Wheel`) | Boven document-canvas | In-/uitzoomen (`±10%`), verankerd rond het midden van de viewport |
| `Escape` | Contextafhankelijk | Sluit achtereenvolgens: Pipet (Eyedropper), lopende asset-plaatsing (afbeelding/handtekening), inline tekstbewerking, Signature Modal, Find & Replace, of Model-kiezer |

### 5.2 Selectie, Tekst & Objecten op het Canvas
| Actie / Sneltoets | Context | Resultaat |
| :--- | :--- | :--- |
| `Dubbelklik` op tekstblok | In `Edit Text` of `Select` | Opent directe inline WYSIWYG-tekstbewerking |
| `Backspace` / `Delete` | Buiten tekstinvoerveld met selectie | Wist/verwijdert het geselecteerde tekstblok of de geselecteerde overlay |
| `Pijltjestoetsen` (`↑ ↓ ← →`) | Buiten tekstinvoerveld met selectie | Verplaatst geselecteerd tekstblok of niet-inkt overlay met `1 pt` |
| `Shift + Pijltjestoetsen` | Buiten tekstinvoerveld met selectie | Verplaatst geselecteerd tekstblok of niet-inkt overlay met `10 pt` |
| `Shift + slepen` bij tekenen vorm | Tools `Rectangle`, `Rounded`, `Ellipse`, `Triangle` | Vergrendelt exact `1:1` hoogte/breedte-verhouding |
| `Shift + slepen` op hoekgreep | Resizen van `Image` of `Signature` | Ontgrendelt beeldverhouding (standaard blijft aspect ratio behouden) |
| `Dubbelklik` op paginakaart | In `Organize`-modus | Opent die pagina direct in de `Edit`-modus |
| `Drag & Drop` op paginakaart | In `Organize` of *Pages*-zijbalk | Herordent de paginavolgorde |
| `Drag & Drop` `.pdf` op venster | Overal in de app | Opent het neergezette PDF-bestand |

### 5.3 Specifieke Dialoog- en Paneelsneltoetsen
| Sneltoets | Component | Actie |
| :--- | :--- | :--- |
| `Enter` | *Find & Replace* zoekveld | Spring naar volgende treffer |
| `Shift + Enter` | *Find & Replace* zoekveld | Spring naar vorige treffer |
| `Escape` | *Find & Replace* | Sluit de zoekbalk |
| `Enter` | *AI Assistant* promptveld | Verzendt de prompt |
| `Shift + Enter` | *AI Assistant* promptveld | Voegt een nieuwe regel toe in de prompt |
| `Enter` | *AI Assistant* model-zoekveld | Selecteert het bovenste resultaat of de ingetypte custom model-slug |
| `Escape` | *AI Assistant* model-zoekveld | Sluit de modelkiezer |
