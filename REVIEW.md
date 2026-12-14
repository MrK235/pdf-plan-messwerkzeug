# Review: MELZER Plan-Messwerkzeug

Stand: 14.12.2026

## Fazit

Die Messlogik ist korrekt, aber `standalone.html` kann per Doppelklick in Chrome/Edge keine PDFs öffnen, und Messungen gehen an mehreren Stellen ohne Rückfrage verloren. Kalibrieren, Strecke, Verlauf, Fläche und CSV-Export rechnen richtig: 10,00 m Referenz ergeben eine 10,00-m-Strecke, das Testrechteck 5,00 m². Optisch ist die App sauber an MELZER angelehnt. Der Quellcode ist in seiner jetzigen Form kaum wartbar.

**Grundlage:** Code von `index.html` und `standalone.html` (beide Dateien sind identisch), `plan-messwerkzeug.html`, `sw.js`, Manifest, Workflow und Doku im Repository `mrk235/pdf-plan-messwerkzeug`. Dazu Tests in Chromium über `file://` und `http://` mit Beispielplan, einer Test-PDF und einer Test-DXF, in Hell und Dunkel, bei 1366 px und 390 px Breite. Zeilenangaben wie `:121` beziehen sich auf `index.html`.

## Kritische Befunde

1. **`standalone.html` lädt per Doppelklick keine PDF.** Über `file://` bleibt die App dauerhaft bei „Plan wird geladen …“ stehen; über `http://` lädt dieselbe PDF in 0,3 s.
    - Ursache (`:121`): Ein Modul-Worker aus einer `blob:`-URL wird unter `file://` (Herkunft „null“) blockiert. PDF.js wartet danach ohne Timeout und ohne Fehlermeldung.
    - In Chromium headless reproduziert; eine Gegenprobe in Chrome/Edge auf dem Desktop steht aus.
    - Lösung, unter `file://` getestet: bei Worker-Fehler auf den Fake-Worker von PDF.js zurückfallen, also `globalThis.pdfjsWorker = await import('data:text/javascript;base64,' + PDFJS_WORKER_B64)`. Dazu ein Lade-Timeout mit Fehlermeldung.
2. **Messungen gehen ohne Rückfrage verloren:** beim Wechsel der PDF-Seite (`:124`), beim Öffnen einer neuen Datei oder des Beispielplans und beim Neuladen oder Schließen des Tabs. Es gibt weder Zwischenspeicher noch `beforeunload`-Warnung. Löschen mit × wirkt sofort und lässt sich nicht rückgängig machen.
3. **Bei PDFs ist die Seitengrenze nicht sichtbar.** Der Renderer bekommt einen Canvas in Größe des ganzen Sichtfensters (`:123`), und PDF.js füllt ihn komplett weiß. Die Arbeitsfläche wird zur weißen Fläche ohne Rand und Schatten. Lösung: `background: 'rgba(0,0,0,0)'` an `page.render` übergeben oder das Bild auf das Seitenrechteck begrenzen.

## Funktion und Bedienung

- **Kalibrierung:** Die gewählte Referenzlinie verschwindet, sobald der Dialog aufgeht, und wird auch danach nie angezeigt. Der Dialog nennt „790,0 Planeinheiten“, eine Zahl ohne Bedeutung für Anwender. Ein Maßstab wie „1:50“ lässt sich nicht eingeben, obwohl er bei PDFs über die PDF-Punkte (1 pt = 0,3528 mm) und bei DXF über `$INSUNITS` berechenbar wäre.
- **DXF-Import schluckt Inhalte ohne Hinweis:** Blockreferenzen (INSERT), TEXT/MTEXT, SPLINE, ELLIPSE und Bögen in Polylinien (Code 42) fehlen, trotzdem meldet die App „Plan geladen“. Bei echten Plänen fehlen damit Türen, Möbel und Beschriftungen. Mindestens eine Meldung „X Elemente nicht unterstützt“ ist nötig. Papierbereich, Layer-Sichtbarkeit und Einheiten werden ebenfalls ignoriert.
- **Leertaste blockiert Buttons (`:110`):** `preventDefault` greift auch, wenn ein Button den Fokus hat. Getestet: Leertaste auf „+“ bewirkt nichts.
- **Touch-Bedienung fehlt:** kein Zoom und kein Verschieben mit zwei Fingern; ein Verlauf lässt sich nur per Doppelklick oder Enter abschließen, es gibt keinen „Fertig“-Button.
- **Bearbeiten fehlt:** Punkte verschieben, Messung im Plan per Klick auswählen, Rückgängig (Strg+Z), Backspace für den letzten Punkt (laut Plan vorgesehen), Entf für die ausgewählte Messung.
- **Präzisionshilfen fehlen:** Shift für 0°/90° und Einrasten auf Linienendpunkten (bei DXF leicht machbar).
- **Uneinheitliche Tastenkürzel:** Ein Verlauf endet mit Enter oder Doppelklick, eine Fläche nur per Klick auf den Startpunkt. Die Werkzeuge haben keine Kürzel (etwa V/K/S/L/F).
- **Fehler und Laden:** Fehler kommen per `alert()`, teils mit englischen PDF.js-Texten (etwa bei Passwortschutz). Große Dateien zeigen keinen Ladeindikator, kleine Dateien „0,0 MB“.
- **Kleinigkeiten:** Die Leertaste kann nach einem Fensterwechsel „hängen“ bleiben (kein Zurücksetzen bei `blur`), dann bleibt der Handmodus aktiv. Mittelklick löst unter Windows das Auto-Scrollen aus, weil `preventDefault` fehlt.

## Oberfläche (UI)

- **Mobil (390 px) ist die Kopfzeile kaputt:** Logo und Buttons überlappen, Plan- und Maßstabsangaben sind abgeschnitten.
- **Doppelte Symbole:** „Kalibrieren“ und „Verlauf“ haben beide das Symbol ⌁ (`:66`). Unter 800 px sind nur noch Symbole sichtbar, Tooltips fehlen. Auch „⌗“ für „Einpassen“ ist nicht erratbar.
- **„Nicht kalibriert“ ist keine Warnung:** Der Status erscheint navyblau, Messungen ohne Maßstab zeigen nur „—“. Nötig sind ein orangefarbener Status und der Hinweis „Erst kalibrieren“. Der CSV-Button ist ohne Begründung deaktiviert.
- **Leerer Zustand:** Das Hintergrundrechteck ist nur 1000 px breit, rechts schaut bei 1366 px ein Streifen Raster heraus. Die Zoomanzeige steht ohne Plan auf „100 %“.
- **Messliste:** Drei Kennzahlen sitzen in einem 2er-Raster, die dritte Kachel steht allein. Der CSV-Button scrollt mit der Liste weg und sollte unten fixiert sein. Verlauf und Fläche haben dieselbe grüne Farbe. Eine ausgewählte Fläche wird im Plan nicht hervorgehoben. Beschriftungen im Plan überlappen und können außerhalb des Sichtbereichs liegen.
- **Schriftgrößen:** Viele Texte sind 10–11 px groß (Kopfzeilen-Chips, Fußzeile, Kennzahlen), zu klein für ein Arbeitswerkzeug. Im Eingabefeld des Dialogs liegen zwei Fokusrahmen übereinander.
- **Dark Mode flackert beim Start:** Das Theme wird erst am Ende des Modul-Skripts gesetzt; beim ersten Zeichnen ist noch keins aktiv. `theme-color` wird nicht angepasst, und der Speicherschlüssel `melzer-plan-theme` weicht vom Suite-Schlüssel `melzer-suite-theme` ab (`shared/theme-init.js`).

## Barrierefreiheit

- Die Werkzeugleiste hat kein `role="toolbar"` und kein `aria-pressed` für das aktive Werkzeug. Der Canvas hat weder Beschriftung noch Textalternative.
- Die Messkarten sind `div` mit `onclick` und damit nicht per Tastatur erreichbar. `renderList()` baut bei jedem Klick alles neu auf, der Fokus geht verloren.
- Der Kalibrierdialog hat kein `role="dialog"`/`aria-modal`, keine Fokusfalle und gibt den Fokus danach nicht zurück.
- Die Statuszeile hat kein `aria-live`. Der Lösch-Button „×“ hat nur ein `title`, kein `aria-label`.

## Code und Architektur

- **Drei Fassungen der App laufen auseinander.** `plan-messwerkzeug.html` hat kein Flächenwerkzeug, wird aber mitveröffentlicht. `index.html` und `standalone.html` sind identische 4-MB-Kopien, ein Build-Skript gibt es nicht. Empfehlung: eine Quelle (`src/`) plus ein kleines Build-Skript für das Standalone-Bundle; GitHub Pages lädt `vendor/` per URL statt 4 MB Base64 (+33 % Größe, bei jedem Start dekodiert).
- **CSS dreifach übereinandergeschichtet (`:11–59`):** erst ein altes dunkles Cyan-Theme, darüber helle Overrides, darüber Dark-Overrides, dazu dreifache Media Queries und `!important`. Variablennamen stimmen nicht: `--cyan` ist navyblau, `--white` dunkelblau. Etwa die Hälfte ist toter Code (`.left`, `.file-card`, `.steps`, `.hint`, `.stat`, `.mark`, `.head-center`, `.upload-small`). Empfehlung: ein Satz Design-Tokens, gemeinsam mit `shared/suite.css`.
- **Minifizierter Code als Quelltext:** `renderList` und `loadDxf` stehen je auf einer Zeile mit rund 2000 Zeichen. Damit gibt es keine lesbaren Diffs, keine Reviews und keine Tests. Messlogik, DXF-Parser und Rendering gehören in eigene Module mit Unit-Tests (Fläche, Länge, DXF-Parsing).
- **Kleinere Fehler:**
    - `shadowBlur = 28 / state.zoom` (`:98`): Der Weichzeichner skaliert nicht mit und ist bei 10 % Zoom 280 px breit.
    - `fit()` erlaubt 0,02 als Zoom-Minimum, `setZoom()` 0,035; bei großen DXF springt der Zoom.
    - Alte PDF-Dokumente werden nie mit `destroy()` freigegeben (Speicherleck).
    - `state.name.replace(/ · Seite \d+$/, '')` (`:124`) ist toter Code.
    - `pointermove` zeichnet ohne `requestAnimationFrame`-Drosselung; große DXF werden träge.
    - Der Name `screen` überdeckt `window.screen`.
- **CSV-Export:** fester Dateiname `messungen.csv`, keine Summen, kein Bezug auf Plan, Seite oder Maßstab. Das JSON-Projektformat aus dem Umsetzungsplan fehlt.
- **Service Worker:** Der Cache-Name ist fest `-v1`, was unkritisch ist, weil zuerst aus dem Netz geladen wird. Offline liefert der Navigations-Fallback für jede Seite `index.html`, auch für `legacy.html`.
- **Workflow:** `configure-pages` mit `enablement: true` braucht meist mehr Rechte, als `GITHUB_TOKEN` hat.
- **Doku:** `PLAN-OPTIMIERT.md` nennt noch `start-local.cmd` und die linke Seitenleiste ab 1440 px, beides gibt es nicht mehr. Das Flächenwerkzeug fehlt in README und Plan. In `.gitattributes` steht noch die überholte `*.cmd`-Regel.

## Was gut ist

- PDF.js 4.10.38 ist nicht von CVE-2024-4367 betroffen.
- Messpunkte liegen sauber in Plankoordinaten und bleiben beim Zoomen und Verschieben deckungsgleich.
- Der CSV-Export hat BOM und `;` als Trenner und öffnet damit sauber in Excel.
- Der Beispielplan mit „Bekannte Breite 10,00 m“ ist ein guter Einstieg.

## Empfohlene Reihenfolge

1. PDF-Laden unter `file://` (Worker-Fallback) und PDF-Seitengrenze beheben: klein und dringend.
2. Datenverlust stoppen: Projekt automatisch im Browser speichern, Rückfrage beim Seiten- oder Dateiwechsel, Rückgängig.
3. Messungen pro Seite speichern, Referenzlinie anzeigen, Maßstab „1:x“ eingeben können, Warnzustand für „Nicht kalibriert“.
4. Quellcode und Build zusammenführen, CSS bereinigen, Tests ergänzen.
5. Touch-Bedienung, Fang- und Ortho-Hilfen, DXF-Vervollständigung, mobile Kopfzeile.
