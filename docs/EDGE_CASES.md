# EDGE_CASES.md — Harde Technische Eisen, Validaties & Verborgen Bugfixes voor V2

Dit document verzamelt alle slimme oplossingen, niet-triviale validaties, wiskundige randgevallen en verborgen bugfixes uit de huidige codebase. Elke regel is geformuleerd als een **harde eis voor de Go + Wails herbouw (V2)** zodat bekende bugs niet opnieuw worden geïntroduceerd.

---

## 1. Geheugenbeheer, Bestandsinvoer & Document-integriteit

### EC-01 — Nooit gedeelde PDF-bytebuffers onbeschermd overdragen
- **Probleem in V1**: Wanneer een `Uint8Array` rechtstreeks naar een PDF-renderer/Web Worker of opslaglaag wordt gestuurd, kan de onderliggende `ArrayBuffer` worden gedetached (`byteLength === 0`), waardoor vervolg-renders of PDF-export crashen.
- **Harde eis V2**: Behandel originele PDF-bronbytes als strikt onveranderlijk (immutable). Geef altijd een kopie/slice door aan de render-engine, font-analyser en export-pipeline. In Go + Wails: houd bron-PDF's veilig aan de Go-kant (op schijf/temp-store of immutable `[]byte`) en stuur per aanvraag alleen benodigde data of verse kopieën naar de frontend.

### EC-02 — Bestandsvalidatie bij openen en drag-and-drop
- **Probleem in V1**: Gebruikers kunnen per ongeluk niet-PDF-bestanden op het venster slepen of via de filepicker selecteren.
- **Harde eis V2**: Valideer altijd zowel bestandsextensie (`.pdf`, case-insensitive) als MIME-type/magic bytes (`%PDF-`). Toon bij ongeldige bestanden een duidelijke foutmelding zonder het huidige document te verliezen.

### EC-03 — Document mag nooit 0 pagina's bevatten
- **Probleem in V1**: Het verwijderen van de laatste pagina (individueel of via *Select All* → *Delete* in Organize) zou een ongeldig leeg document veroorzaken.
- **Harde eis V2**: Blokkeer paginaverwijdering zowel in de UI als in de domeinlogica wanneer `totaalAantalPaginas - aantalTeVerwijderen < 1`.

### EC-04 — Afbeeldingen normaliseren vóór PDF-export en fouttolerantie
- **Probleem in V1**: Gebruikers uploaden regelmatig `.webp` of niet-standaard gecodeerde afbeeldingen, terwijl PDF-encoders doorgaans alleen PNG en JPEG accepteren. Een enkele corrupte afbeelding mag nooit de hele PDF-export laten falen.
- **Harde eis V2**: Converteer niet-PNG/JPEG-afbeeldingen (zoals WebP) tijdens export eerst naar PNG. Vang decodeerfouten per individuele afbeelding op en sla een defecte afbeelding veilig over zodat de rest van de PDF wel exporteert.

---

## 2. PDF-Rendering, Zoom & Viewport-stabiliteit

### EC-05 — Race-vrije rendering met annulering van verouderde rendertaken
- **Probleem in V1**: Snel zoomen of scrollen start meerdere overlappende rendertaken op hetzelfde canvas, wat leidt tot verminkte rendering of uitzonderingen.
- **Harde eis V2**: Koppel elke rendertaak per pagina-canvas aan een strikt oplopend volgnummer (`renderToken`) en een annuleerbare context/handle. Annuleer lopende rendertaken zodra een nieuwe render voor dezelfde pagina wordt gevraagd, en negeer annuleringsfouten (`RenderingCancelledException` / `context.Canceled`) stilzwijgend.

### EC-06 — Anti-flikker renderen via offscreen buffer
- **Probleem in V1**: Direct op het zichtbare canvas resizen en opnieuw tekenen veroorzaakt bij elke zoomstap een korte witte flits.
- **Harde eis V2**: Render altijd eerst naar een **offscreen buffer/canvas** en kopieer (blit) het resultaat pas atomisch naar het zichtbare canvas zodra de hele pagina klaar is.

### EC-07 — Slimme zoom-debounce en DPR-begrenzing
- **Probleem in V1**: Bij continu zoomen overbelast elke tussenstap de CPU/GPU; op 3×/4× Retina-schermen exploderen canvas-geheugen en rendertijd.
- **Harde eis V2**:
  - Eerste render van een pagina: `0 ms` vertraging (direct scherp).
  - Alleen-zoom-wijzigingen: `75 ms` debounce op her-renderen (terwijl CSS-schaling directe visuele feedback geeft).
  - Begrens de Device Pixel Ratio (`dpr`) op maximaal `2.0`.

### EC-08 — Geen linker-clipping bij hoog zoomniveau
- **Probleem in V1**: Een gecentreerde Flexbox-container (`items-center`) binnen een scrollbare viewport knipt bij hoge zoom (wanneer de pagina breder is dan het venster) de linkerrand van de pagina onbereikbaar af.
- **Harde eis V2**: Gebruik `min-w-max mx-auto` (of een gelijkwaardige safe-center layout) op de pagina-wrapper binnen de scrollcontainer zodat een breed ingezoomde pagina altijd volledig van uiterst links tot uiterst rechts scrollbaar blijft.

### EC-09 — Zoom verankeren rond het midden van de viewport
- **Probleem in V1**: Zonder scroll-compensatie springt het document bij elke zoomactie weg van de plek waar de gebruiker naar kijkt.
- **Harde eis V2**: Sla vóór een zoomwijziging de relatieve middelpuntpositie op (`ratioX = (scrollLeft + clientWidth / 2) / scrollWidth` en idem voor `Y`) en herstel de scrollpositie synchroon vóór de volgende paint (`useLayoutEffect`). Begrens zoom altijd tussen `40%` (`0.4`) en `250%` (`2.5`).

---

## 3. Coördinatenstelsel, Rotatie & Vector-Export

### EC-10 — Exacte vertaling tussen schermcoördinaten (top-down) en PDF-coördinaten (bottom-up)
- **Probleem in V1**: UI-elementen rekenen vanaf linksboven (`y` naar beneden), terwijl PDF-pagina's rekenen vanaf linksonder (`y` naar boven) in punten (`1/72 inch`).
- **Harde eis V2**: Sla alle posities, breedtes, hoogtes en tekengroottes modelmatig op in **PDF-punten (`pt`)** relatief aan de gevisualiseerde pagina (onafhankelijk van zoom en DPI), en pas bij export consequent `pdfY = pageHeight - uiY` toe (inclusief baseline-offset voor tekst).

### EC-11 — Combineren van intrinsieke PDF-rotatie en gebruikersrotatie bij export
- **Probleem in V1**: Een bron-PDF kan al een ingebouwde `/Rotate`-waarde (90/180/270°) hebben. Als de gebruiker de pagina daarna nogmaals roteert, schuift de ingesloten pagina uit het zicht als de translatie niet meerekent.
- **Harde eis V2**: Bereken `totalRot = (intrinsicRotation + userRotation) % 360` en pas voor elke kwadrant de exacte translatie toe bij het plaatsen van de embedded bronpagina:
  - `0°`: `(x: 0, y: 0)`
  - `90°`: `(x: 0, y: outHeight)` met rotatie `-90°` (of overeenkomstige matrix afhankelijk van tekenrichting van de PDF-library)
  - `180°`: `(x: outWidth, y: outHeight)`
  - `270°`: `(x: outWidth, y: 0)`
  Zorg dat visuele rotatie in de editor en geëxporteerde rotatie 100% identiek zijn voor alle 4 de kwadranten.

### EC-12 — Tekst her-extraheren bij paginarotatie met behoud van eigen tekst
- **Probleem in V1**: Na het roteren van een pagina kloppen de coördinaten van geëxtraheerde originele PDF-tekstblokken niet meer.
- **Harde eis V2**: Wissel bij `±90°` rotatie direct `width` en `height` van de pagina om, extraheer de originele PDF-tekstblokken opnieuw voor de nieuwe rotatiehoek, en behoud daarbij alle door de gebruiker zelf toegevoegde tekstblokken (`isOriginal === false`).

### EC-13 — WinAnsi-sanitisatie voor standaard PDF-lettertypen
- **Probleem in V1**: Standaard PDF-14 lettertypen (Helvetica, Times, Courier) ondersteunen alleen WinAnsi / Latin-1; typografische aanhalingstekens (`“ ” ‘ ’`), gedachtenstreepjes (`– —`), ellips (`…`), bullets (`•`) of emoji laten de PDF-encoder crashen.
- **Harde eis V2**: Normaliseer voor niet-Unicode/Standard-14 fonts altijd gekrulde quotes naar rechte quotes, en/em-dashes naar `-`, ellips naar `...`, NBSP naar spatie en filter onondersteunde tekens weg. Voor volledige Unicode-ondersteuning in V2 (Go) altijd bij voorkeur een embedded TrueType/OpenType font met subsetting gebruiken.

---

## 4. Inline Tekstbewerking, Reflow & Kleur-sampling

### EC-14 — Intelligente regel- en alinea-clustering zonder kolommen te vermengen
- **Probleem in V1**: PDF-tekst bestaat uit losse stukjes (`spans`). Te agressief samenvoegen plakt tabelkolommen aan elkaar; te weinig samenvoegen maakt alinea's onbewerkbaar.
- **Harde eis V2**:
  - Groepeer spans op dezelfde regel alleen binnen een baseline-tolerantie van `0.42 × fontSize`.
  - Breek een regel op wanneer de horizontale kloof tussen twee spans groter is dan `2.1 × fontSize` (beschermt tabelkolommen).
  - Voeg opeenvolgende regels alleen samen tot één alinea als ze vergelijkbare stijl/grootte hebben, horizontaal overlappen (`overlap >= -4 pt`), en de nieuwe regel niet begint met een opsommingsteken (`/^[•\-–—*]|\d+[.)]\s/`).

### EC-15 — Verschil tussen verwijderen van originele vs. toegevoegde tekst
- **Probleem in V1**: Als een origineel PDF-tekstblok gewoon uit de array wordt verwijderd, verdwijnt ook het achtergrondmasker en komt de oorspronkelijke PDF-tekst er weer doorheen.
- **Harde eis V2**:
  - Verwijderen van een **origineel** PDF-tekstblok (`isOriginal: true`) verwijdert het object **niet**, maar zet `text = ""` en `isModified = true`. Zo blijft het achtergrondmasker actief op zowel canvas als in de geëxporteerde PDF.
  - Verwijderen van een **zelf-toegevoegd** tekstblok (`isOriginal: false`) verwijdert het object wél uit de lijst.

### EC-16 — Per-regel maskering in plaats van grove bounding-box maskering
- **Probleem in V1**: Een enkel rechthoekig wit vlak over het volledige tekstblok veegt vaak aangrenzende tabelranden, onderstrepingen of grafische lijnen weg.
- **Harde eis V2**: Bewaar de exacte rechthoeken van de oorspronkelijke tekstregels (`originalLineRects`) en maskeer bij bewerking elke oorspronkelijke regel afzonderlijk met een kleine marge van `1.5 pt` (en alleen voor het nieuwe vak als de gebruiker het blok heeft verplaatst of vergroot).

### EC-17 — Gekwantiseerde achtergrond-sampling en hoog-contrast inkt-sampling
- **Probleem in V1**: Gemiddelde pixelwaarden rondom tekst geven door anti-aliasing en nabije pixels modderige grijstinten; gemiddelde pixelwaarden binnenin tekst geven te lichte (uitgewassen) tekstkleuren.
- **Harde eis V2**:
  - **Achtergrondkleur**: Bemonster pixels langs de rand (perimeter) van het tekstblok, kwantiseer de RGB-waarden per kanaal (`value >> 3`) naar buckets en kies de **meest voorkomende kleur (modus)** om anti-aliasing-ruis volledig te negeren.
  - **Voorgrond-/inktkleur**: Bereken voor pixels binnen het tekstvak de kleurafstand tot de bemonsterde achtergrondkleur en middel uitsluitend de **top 16% pixels met het hoogste contrast** (`distance >= maxDist * 0.84`). Gebruik bij ontbreken van voldoende contrast een luminantie-fallback (zwart op lichte achtergrond, wit op donkere achtergrond).

### EC-18 — Ergonomie van tekstvakken & Optical Stroke Thickness
- **Harde eis V2**:
  - Een enkele klik met `Add Text` (zonder te slepen) moet altijd een bruikbaar minimumkader aanmaken (`minimaal 220 × 32 pt`).
  - Inline `<textarea>` past zijn hoogte live aan de inhoud aan zodat tekst nooit wordt afgesneden tijdens het typen.
  - `Optical Stroke Thickness` (`0–1.5 pt`) moet zowel live op het canvas (`-webkit-text-stroke`) als bij PDF-export (PDF `TextRenderingMode.FillAndOutline` met overeenkomstige stroke-breedte) identiek worden gerenderd.

---

## 5. Annotaties, Tekenen, Handtekeningen & Gum

### EC-19 — Automatisch strak bijsnijden van handtekeningen
- **Probleem in V1**: Een getekende of getypte handtekening op een groot canvas heeft enorme transparante marges, waardoor het selectiekader op de PDF onhandig groot wordt.
- **Harde eis V2**: Scan na tekenen of typen alle pixels met `alpha > 10`, bepaal de minimale bounding box, voeg exact `12 px` marge rondom toe en exporteer die bijgesneden PNG inclusief de juiste `aspectRatio`.

### EC-20 — Omgekeerde Shift-logica voor vormen vs. afbeeldingen/handtekeningen
- **Harde eis V2**:
  - Bij het **tekenen van vormen** (`Rectangle`, `Rounded`, `Ellipse`, `Triangle`): standaard vrije verhouding; `Shift` ingedrukt vergrendelt `1:1`.
  - Bij het **resizen van afbeeldingen en handtekeningen**: standaard **verhouding vergrendeld** (zodat logo's en handtekeningen niet per ongeluk vervormen); `Shift` ingedrukt ontgrendelt vrije schaling.

### EC-21 — Batch-verwijdering met live preview voor de Gum (Eraser)
- **Probleem in V1**: Direct tijdens het slepen objecten één voor één verwijderen vervuilt de Undo-geschiedenis met tientallen stappen en geeft geen visuele feedback vóór verwijdering.
- **Harde eis V2**: Houd tijdens een gum-beweging een set van geraakte overlay-ID's bij, markeer die objecten live in rood op het canvas, en verwijder alle geraakte objecten pas bij `pointerup` in **één enkele Undo-stap**.

### EC-22 — Doorlopende nummering van Sticky Notes
- **Harde eis V2**: Bereken de nummers van plaknotities (`#1, #2, …`) dynamisch in paginavolgorde over het hele document (niet opgeslagen als statische teller), zodat herordenen, invoegen of verwijderen van pagina's nooit gaten of dubbele nummers achterlaat.

---

## 6. Undo/Redo, Zoeken/Vervangen & Lokale Opslag

### EC-23 — Geen geschiedenis-vervuiling bij continue interacties
- **Probleem in V1**: Elke muisbeweging tijdens slepen/resizen, elke toetsaanslag of elke slider-stap opslaan vult de 50-stappen Undo-buffer binnen seconden.
- **Harde eis V2**: Voer live updates tijdens slepen, resizen, inline typen en slider-bewegingen uit zonder een history-snapshot aan te maken (`recordHistory = false`). Commit pas **één genaamde snapshot** bij `pointerup`, `blur` of expliciete actie.

### EC-24 — Diepe snapshots en veilige buffer-trimming
- **Probleem in V1**: Oppervlakkige kopieën zorgen dat latere wijzigingen oude Undo-stappen stiekem mee-muteren; bij het overschrijden van `maxHistorySteps` kan `currentIndex` uit de pas lopen.
- **Harde eis V2**: Maak altijd een diepe kloon van de paginalijst en overlays voor elke history-entry. Wanneer de oudste entries worden weggeknipt om binnen `maxHistorySteps` te blijven, verlaag `currentIndex` met exact het aantal verwijderde items.

### EC-25 — Veilige regex-escaping bij Find & Replace
- **Probleem in V1**: Zoeken naar tekens zoals `$`, `.`, `(`, `)`, `[`, `?` of `+` (veelvoorkomend in bedragen en juridische documenten) breekt een onbeschermde `RegExp` of geeft foutieve vervangingen.
- **Harde eis V2**: Ontsnap altijd alle regex-metatekens in de zoekterm (`/[.*+?^${}()|[\]\\]/g` → `\\$&`) en reset `regex.lastIndex = 0` vóór elk nieuw tekstblok. Voer *Replace All* altijd uit als één enkele Undo-stap.

### EC-26 — Fouttolerante lokale opslag en auto-save zonder race-condities
- **Probleem in V1**: Browser-opslag (IndexedDB) kan ontoegankelijk zijn of quota-fouten geven; snel wisselen van document tijdens een lopende auto-save timer mag nooit het verkeerde document overschrijven.
- **Harde eis V2**: Annuleer lopende debounce-timers direct bij het wisselen of laden van een ander document en koppel elke opslagactie expliciet aan het `doc.id` van het moment van wijzigen. Gebruik in Go + Wails atomaire bestands-writes (schrijf naar `.tmp` + rename) of SQLite-transacties zodat een crash nooit een opgeslagen concept beschadigt.

---

## 7. Diepe PDF-Fontinspectie & Hybrid Font Forge

### EC-27 — Ontrafelen van geobfusceerde PDF-fontnamen
- **Probleem in V1**: Veel PDF-generatoren (Word, Chrome, LaTeX, Acrobat) slaan fonts op onder nietszeggende namen als `ABCDEF+CIDFont+F1`, `g_d0_f1`, `TT0` of met opgestapelde suffixes (`-BoldItalic-Identity-H`).
- **Harde eis V2**:
  1. Strip 6-letterige subset-prefixes (`^[A-Z]{6}\+`), encoding-suffixes (`-Identity-H`, `-WinAnsi`, enz.) en gestapelde stijl-suffixes (in meerdere passes, tot 4 rondes).
  2. Inspecteer de binaire `/FontFile`, `/FontFile2` en `/FontFile3` streams en lees de **OpenType/SFNT `name`-tabel** uit (Name IDs `1, 2, 4, 6, 16`) met ondersteuning voor zowel **UTF-16BE** (Windows/Unicode platform) als **MacRoman** (Macintosh platform) om de echte familienaam terug te vinden.
  3. Loop recursief door `/Resources/Font` op pagina's, overgeërfde `/Pages`-knopen, Type0 `/DescendantFonts` én geneste **Form XObjects** met strikte **cyclusdetectie** (`visitedDicts`/`visitedNodes`) zodat circulaire PDF-referenties geen oneindige lus veroorzaken.

### EC-28 — Meerlaagse vector-glyph-extractie uit PDF-subsets
- **Probleem in V1**: Geen enkele PDF-parser kan alle ingesloten fonttypen (CFF, TrueType, CIDFont, Type 3, gerepareerde subsets zonder volledige `cmap`) in één stap uitlezen.
- **Harde eis V2**: Implementeer een gefaseerde extractie-pipeline met fallbacks:
  - **Laag 1A**: Outline/DrawOPS-extractie rechtstreeks uit de PDF-renderer (inclusief samengestelde accenten).
  - **Laag 1B**: OpenType-parsing op de gerepareerde binaire fontstream.
  - **Laag 1C**: Type 3 `charProc` vector-operatoren.
  - **Laag 2**: Directe sweep over alle indirecte `/Type /Font` objecten in de PDF met resolutie via `/ToUnicode` CMap en `/Encoding /Differences`.

### EC-29 — Strikte stijlscheiding met geometrische stam- en schuintemeting
- **Probleem in V1**: PDF-subsets markeren Bold of Italic vaak niet netjes in hun naam of flags. Als een vette kop-glyph per ongeluk in de Regular-tabel belandt, wisselen dunne en dikke letters willekeurig af in een zin.
- **Harde eis V2**: Classificeer glyphs op basis van zowel font-metadata **als geometrische meting**:
  - Meet de horizontale stamdikte met scanlines op **24%, 34%, 66% en 76%** van de glyph-hoogte en neem het **35e percentiel** (negeert dwarsbalken en brede bogen).
  - Meet de schuinte via het zwaartepunt van de bovenste vs. onderste helft: `slant > 0.085` → Italic.
  - Classificeer als Bold zodra `stem >= baselineStem * 1.24` én het absolute verschil `>= 20` eenheden (op 1000 UPM) bedraagt.

### EC-30 — Winding-onafhankelijke contourverdikking zonder binnen-inversie
- **Probleem in V1**: TrueType-fonts gebruiken kloksgewijze buitencontouren, terwijl PostScript/CFF-fonts tegen de klok in werken. Een naïeve contour-offset voor *Stroke Thickness* of auto-Bold keert gaten (zoals in `O`, `e`, `a`, `8`) binnenstebuiten of laat dunne stammen verdwijnen.
- **Harde eis V2**:
  - Bepaal buiten- vs. binnencontouren (gaten) volledig onafhankelijk van winding-richting via **polygon-nestingsdiepte** (`pointInPolygon` + `signedPolygonArea`).
  - Begrens negatieve versmalling tot maximaal `34%` van de kleinste dimensie van de contour.
  - Controleer na verplaatsing het teken van het oppervlak (`signedArea`): als een contour is omgeklapt (teken omgedraaid), val direct terug op de originele contour.

### EC-31 — Spec-conforme OpenType-compilatie & directe hot-reload
- **Harde eis V2**:
  - Neem altijd een geldige `.notdef` (index 0) en `space` (unicode 32, breedte afgeleid van `avgAdvanceWidth * 0.48`) op.
  - Vul de OpenType `OS/2`-tabel exact in: `usWeightClass = 400` (Regular/Italic) of `700` (Bold/Bold Italic) en `fsSelection` bits (`0x20` Bold, `0x01` Italic, `0x40` Regular).
  - Kalibreer automatisch gegenereerde Bold-uitbreiding (`autoBoldDelta`) op het gemeten stamverschil tussen echte PDF-Bold en PDF-Regular glyphs (begrensd op `14–34` eenheden, fallback `28%` van Regular-stam begrensd op `18–30`), en gebruik `tan = 0.20` (`≈ 11.3°`) voor Italic-obliquing en `-0.20` voor de-obliquing naar Regular.
  - Verwijder bij het updaten van een Hybrid font eerst de eerdere `FontFace`-registratie uit de browser/WebView voordat de nieuwe versie wordt geladen, zodat dikte- en glyph-aanpassingen direct zonder herstart zichtbaar zijn.

---

## 8. AI Assistant, OAuth PKCE & Beveiligingsvalidaties

### EC-32 — Ruwe API-sleutel verlaat nooit de backend
- **Probleem in V1**: OpenRouter API-sleutels mogen nooit in client-JavaScript, `localStorage` of frontend-state terechtkomen.
- **Harde eis V2**:
  - Bewaar de echte OpenRouter API-sleutel uitsluitend in de Go-backend (bijv. OS Keychain of sessiebestand met strikte `0600`-rechten en 90-dagen TTL).
  - De frontend (Wails WebView) werkt hooguit met een ondoorzichtig sessietoken of rechtstreekse Go-bindings.
  - Als de backend meldt dat een opgeslagen sessie niet meer geldig is (`!openrouterConnected`), wist de frontend automatisch de verouderde lokale sessiereferentie.

### EC-33 — Veilige OAuth PKCE (`S256`) flow & callback-afhandeling
- **Harde eis V2**:
  - Gebruik altijd PKCE met `SHA-256` (`S256`).
  - Bewaar elke `code_verifier` gekoppeld aan `state` met een korte TTL (`10 minuten`) en verwijder hem **vóór** de token-uitwisseling (strikt eenmalig gebruik tegen replay-aanvallen).
  - Accepteer de callback zowel mét als zonder afsluitende slash (`/auth/openrouter/callback` en `/auth/openrouter/callback/`).
  - Escape `<` als `\u003c` bij het injecteren van JSON in de callback-HTML om XSS te voorkomen, en verifieer altijd `event.origin` bij `window.postMessage`.
  - Bescherm state-changing HTTP-endpoints met Same-Origin of Bearer-verificatie (in Wails deels natuurlijk opgelost via interne Go-methoden, maar blijft essentieel voor lokale OAuth-callback-listeners).

### EC-34 — Strikte input-, model- en output-sanitisatie voor AI-aanroepen
- **Harde eis V2**:
  - **Invoerlimieten**: Maximaal `160` tekstblokken per verzoek, `2.500` tekens per blok, `4.000` tekens voor de gebruikersprompt en maximaal `24` glyphs per AI-synthesebatch (UI stuurt batches van `14`).
  - **Model-validatie**: Valideer model-ID's tegen een strikte slug-regex; filter dubbele routing-varianten (`:batch`, `:tee`, `:nitro`, `:floor`, `:extended`) uit de keuzelijst; strip niet-ASCII tekens uit de `HTTP-Referer`-header.
  - **Uitvoer-validatie**:
    - Bij documentbewerkingen: negeer AI-voorstellen met een onbekende `blockId` of waar `after === before` (geen daadwerkelijke wijziging).
    - Bij glyph-synthese: strip alle niet-toegestane karakters uit door AI gegenereerde SVG-paden voordat ze worden geparsed, en controleer dat het resultaat geldige commando's en een niet-lege bounding box oplevert.

---

## 9. V1-aandachtspunt om in V2 structureel op te lossen

### EC-35 — Volledige Thema- & Accentkleur-consistentie
- **Bekende tekortkoming in V1**: Hoewel *Settings*, *StudioToolbar*, *HistoryPanel* en *App* CSS-variabelen en `dark:`-klassen gebruiken, bevatten onderdelen zoals *LeftStudioRail*, *OrganizePagesView*, *FindReplaceBar* en *SignatureModal* nog hardcoded licht-modus hexkleuren (`#FFFFFF`, `#F8F9FB`, `#E2E5EC`, `#111827`, `#1D4ED8`), waardoor *Dark Slate*, *Warm Paper* en alternatieve accentkleuren daar niet volledig doorwerken.
- **Harde eis V2**: Gebruik in alle schermen, zijbalken, modals en zwevende panelen uitsluitend semantische design-tokens (`--color-surface`, `--color-surface-subtle`, `--color-border-hairline`, `--color-ink`, `--color-accent`, enz.) zodat elk thema en elke accentkleur 100% consistent door de hele applicatie heen werkt.
