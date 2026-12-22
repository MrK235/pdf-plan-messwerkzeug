# Code-Review und UI/UX-Prüfung · Plan-Messwerkzeug v0.3.0

Stand: 22.12.2026 · geprüfter Commit `6b2f443` (v0.3.0)

> **Nachtrag v0.3.1:** Alle P1-Befunde sind behoben: F1–F10, U1, U2 und S1. Alle Korrekturen außer S1 sind in Chromium oder mit Unit-Tests nachgeprüft. Die folgenden Abschnitte und Zeilennummern beschreiben den Stand vor der Korrektur. Die P2- und P3-Befunde sind weiter offen. Zu S1: `legacy.html` bleibt online, die Codeausführung über PDFs ist mit `isEvalSupported: false` abgeschaltet. Bibliotheken lädt die Seite weiterhin von cdnjs und esm.sh.

## 1. Ergebnis

Die Grundlage ist gut: klare Module, keine Laufzeitabhängigkeiten außer PDF.js, Messpunkte in Plankoordinaten, sauberes Escaping, stimmiges Design. Tests und Build laufen fehlerfrei.

**Für verbindliche Aufmaße ist die Version trotzdem noch nicht reif.** Zehn Fehler können Messwerte verfälschen, gespeicherte Arbeit löschen oder das Werkzeug unbedienbar machen. Alle zehn sind im Browser oder per Skript reproduziert. Die meisten brauchen nur kleine, örtlich begrenzte Korrekturen.

| Bereich | Urteil |
| --- | --- |
| Architektur, Lesbarkeit | gut |
| Messgenauigkeit | Rechenkern richtig, Bedienfehler verfälschen Werte (F4–F6, F10) |
| Datensicherheit | unzureichend (F1–F3) |
| DXF-Import | brauchbar bei mittelgroßen Plänen in mm, sonst nicht (F7, F15–F17) |
| UI am Desktop | gut, Schwächen im Dunkelmodus und bei 1024 px |
| UI mobil | Kalibrieren per Fingertipp nicht möglich (F8) |
| Barrierefreiheit | gute Basis, Messen nur mit Zeigegerät |
| Tests, Auslieferung | nur Geometrie, CSV und DXF getestet; keine Prüfung vor dem Merge |

## 2. Vorgehen

- Alle Dateien in `src/`, Build, Service Worker, Workflow, Tests und Dokumentation gelesen; `legacy.html` nur auf Einbindung und Sicherheit geprüft.
- `npm test`: 15 von 15 bestanden. `npm run build`: Ergebnis identisch mit den eingecheckten Dateien.
- App in Chromium bedient: 1366×768, 1024×768, 820×1180, 390×844, 844×390, hell und dunkel, Maus und simulierte Berührung. `standalone.html` öffnet PDFs unter `file://` ohne Netzzugriff.
- Testdateien selbst erzeugt: mehrseitige PDF, DXF in mm und m, ANSI-kodierte DXF, DXF mit 150 000 Linien. Automatische Barrierefreiheitsprüfung mit axe-core.

**Nicht geprüft:** echte Kundenpläne, reale Mobilgeräte, Safari, Firefox und Microsoft Excel (CSV mit LibreOffice geprüft).

Belegart: **[R]** reproduziert, **[C]** aus dem Code abgeleitet.

## 3. Dringende Fehler (P1)

### F1 · Escape löscht gespeicherte Messungen endgültig [R]
`src/js/main.js:109-114`, `src/js/ui.js:39-42`

Beim erneuten Öffnen einer Datei fragt die App „Wiederherstellen / Verwerfen“. Escape zählt als „Verwerfen“ und entfernt den Speicherstand sofort, ohne Rückgängig.

**Vorschlag:** Ohne Rückfrage wiederherstellen und danach „Neu beginnen“ anbieten. Mindestens: Nur ein ausdrücklicher Klick auf „Verwerfen“ löscht, Escape lässt den Stand unangetastet.

### F2 · Neuladen bei offenem Dialog löscht den Speicherstand [R]
`src/js/main.js:104` und `:378`, `src/js/store.js:165-173`

`resetDocument()` setzt den neuen Plan mit leeren Seiten, bevor die Rückfrage beantwortet ist. Wird der Tab dann geschlossen oder neu geladen, speichert `beforeunload` den leeren Zustand. Das entfernt den Eintrag.

**Vorschlag:** Erst laden und entscheiden, dann den Zustand setzen. `saveNow()` darf nur nach einer echten Änderung schreiben oder löschen.

### F3 · Kalibrierung ohne Messung geht verloren [R]
`src/js/main.js:107-108`

Wiederhergestellt wird nur, wenn Messungen vorhanden sind. Ein Plan mit Maßstab, aber ohne Messung, öffnet wieder als „Nicht kalibriert“, und der Eintrag wird beim Verlassen gelöscht. Die README verspricht das Gegenteil.

**Vorschlag:** Auch bei vorhandenem Maßstab wiederherstellen.

### F4 · Ein Klick auf einen Endpunkt verändert die Messung [R]
`src/js/canvas.js:185` und `:216-223`

Beim Auswählen reicht 1 px Bewegung, dann springt der Punkt zum Zeiger. Der Fangbereich ist 10 px groß, bei Touch 18 px. Im Test wurden aus **8,08 m** nach bloßem Anklicken **8,22 m**.

**Vorschlag:** Ziehen erst ab etwa 4 px (Touch 8 px) beginnen und den Abstand zwischen Zeiger und Punkt beim Ziehen beibehalten.

### F5 · Schneller Seitenwechsel ordnet Messungen der falschen Seite zu [R]
`src/js/main.js:174-190`, `src/js/pdf.js:105-112`

Zwei schnelle Wechsel überholen sich, wenn eine der Seiten schon geladen war. Danach zeigt die Auswahl Seite 2, zu sehen ist aber Seite 3. Messungen und Maßstab landen bei Seite 2.

![Auswahl zeigt Seite 2, dargestellt ist Seite 3](docs/review/seitenwechsel-falsche-seite.png)

**Vorschlag:** Anfragen nummerieren und veraltete Antworten verwerfen. `pdfView.page` und `state.page` gemeinsam setzen, erst nach erfolgreichem Laden.

### F6 · „1:1.000“ wird als 1:1 übernommen [R]
`src/js/geometry.js:26-38`

Der Tausenderpunkt gilt als Dezimalpunkt: `1:1.000` ergibt 1:1, `1:2.500` ergibt 1:2,5. Alle Längen sind dann um den Faktor 1000 falsch, die Anzeige meldet grün „Kalibriert“. Auch eine Referenzlänge `1.200` wird zu 1,2 m.

**Vorschlag:** Im Maßstab Punkt plus genau drei Ziffern als Tausendertrennung lesen. Bei Längen in diesem Format nachfragen. Unübliche Maßstäbe unter 1:5 bestätigen lassen.

### F7 · DXF-Pläne passen je nach Einheit nicht ins Bild [R]
`src/js/canvas.js:5` und `:62`, `src/js/dxf.js:319`

Die Zoomgrenzen sind feste Zahlen, DXF-Einheiten aber beliebig.

- **mm:** Bei 1366×768 passen nur Pläne bis rund 45 × 25 m. Eine 120-m-Halle erscheint als einzelne senkrechte Linie und lässt sich nicht herauszoomen.
- **m:** Ein 20-m-Grundriss erscheint rund 60 px breit. Bei maximalem Zoom entspricht 1 m nur 32 px. Der Rand misst mindestens 15 Einheiten, hier also 15 m.

![Links: 120-m-Halle in mm nach „Einpassen“. Rechts: 20-m-Grundriss in m.](docs/review/dxf-einpassen-mm-und-m.png)

**Vorschlag:** Grenzen aus der Plangröße ableiten, etwa das 0,5- bis 200-Fache des Einpass-Zooms. Den Rand nur relativ berechnen (2 %). „100 %“ bei DXF als „eingepasst“ definieren.

### F8 · Auf Handy und Tablet liegt der Kalibrierdialog außerhalb des Bildes [R, simuliert]
`src/styles.css:80` und `:217`

Die ausgeblendete Messliste liegt rechts neben dem Bild und verbreitert die Seite von 390 auf 767 px. Dialoge zentrieren sich an dieser Breite, „Übernehmen“ ist auf dem Handy nicht antippbar. Beim Tablet verbreitert sich die Seite ebenfalls (820 auf 1198 px).

![Links: Ist-Zustand. Rechts: Gegenprobe mit einer CSS-Zeile.](docs/review/mobil-kalibrierdialog-ist-und-gegenprobe.png)

**Vorschlag:** `main { overflow: hidden; }`. In der Gegenprobe war die Seite wieder 390 px breit und der Knopf bedienbar. Zusätzlich braucht der Dialog im Querformat eine Maximalhöhe mit Bildlauf: Bei 844×390 ist er 422 px hoch.

### F9 · Nach einem Wechsel der Pixeldichte stimmen Zeichnung und Klick nicht überein [R, simuliert]
`src/js/canvas.js:41-47` und `:287-289`

Wandert das Fenster auf einen Monitor mit anderer Skalierung und bleibt die CSS-Größe gleich, behält die Zeichenfläche ihre alte Auflösung. Gezeichnet wird schon mit der neuen. Der Plan erscheint doppelt so groß, Klicks landen an anderer Stelle.

![Plan doppelt so groß, Zoom-Anzeige unverändert 116 %](docs/review/pixeldichte-versatz.png)

**Vorschlag:** In `draw()` die Größe der Zeichenfläche gegen die aktuelle Pixeldichte prüfen und bei Abweichung `resize()` ausführen.

### F10 · Überkreuzte Flächen liefern stillschweigend falsche Werte [R]
`src/js/geometry.js:16-23`

Bei falscher Punktreihenfolge heben sich Teilflächen auf. Im Test ergab eine überkreuzte Fläche **0,00 m²**, ohne Hinweis. Bei teilweiser Überkreuzung wirkt der Wert plausibel und ist trotzdem falsch.

**Vorschlag:** Überschneidungen erkennen, Fläche rot markieren, „Fläche überkreuzt sich“ anzeigen und nicht in die Summe aufnehmen.

## 4. Weitere Fehler (P2)

| Nr. | Befund | Vorschlag |
| --- | --- | --- |
| F11 [R] | Doppelklick auf den Endpunkt einer Strecke startet ungewollt eine neue. Doppelklick auf den Startpunkt schließt die Fläche, meldet dann aber „benötigt mindestens drei Eckpunkte“ (`canvas.js:127-143`, `:248`). | Den zweiten Klick eines Doppelklicks (`e.detail > 1`) nach dem Abschluss ignorieren. |
| F12 [R] | Zweiter Finger beim Punktziehen: Punkt ist verschoben, Liste und Speicher zeigen den alten Wert (`canvas.js:171-175`). | Ziehen vor Beginn der Zoomgeste abschließen, also `touch()` aufrufen. |
| F13 [R] | Strg+Z während eines Entwurfs macht die letzte gespeicherte Messung rückgängig statt des letzten Punkts. Auf Seite 2 ändert es unsichtbar Seite 1 (`main.js:88`, `store.js:33-58`). | Im Entwurf erst Punkte zurücknehmen. Seite im Verlauf merken und dorthin wechseln. |
| F14 [R] | CSV: Der Maßstab `1:50` wird als Uhrzeit 01:50 gelesen. Ein Name wie `=1+1` wird als Formel ausgeführt (`csv.js`, `main.js:298`). | Maßstabszahl `50` ausgeben. Texte, die mit `=`, `+`, `-` oder `@` beginnen, entschärfen. Werte ohne Tausenderpunkt schreiben. |
| F15 [R] | DXF wird immer als UTF-8 gelesen. Ältere Dateien zeigen „K�che“; `\U+00FC` bleibt als Code stehen (`main.js:145`, `dxf.js:172`). | `$DWGCODEPAGE` auswerten, sonst auf Windows-1252 zurückfallen. `\U+XXXX` umwandeln. |
| F16 [R] | Blockattribute (`ATTRIB`), oft Raumnummern und Raumstempel, fehlen ohne Hinweis. Gemeldet wird nur das unwichtige `ATTDEF`. MTEXT zeigt Reste wie `\pxqc;` und `\S1/2;` (`dxf.js:6`, `:172-178`). | `ATTRIB` wie TEXT zeichnen, `ATTDEF` still auslassen, Formatcodes ergänzen. |
| F17 [R] | Blöcke auf *ausgeschalteten* Layern verschwinden ganz; in CAD bleiben Teile auf sichtbaren Layern stehen. Nach 20 000 Blockinstanzen bricht der Import ohne Meldung ab. Bei gespiegelten Ellipsenbögen wird die Extrusion ignoriert (`dxf.js:198-202`, `:239`, `:291`). | „Aus“ und „gefroren“ trennen, den Abbruch melden, Nebenachse bei negativer Extrusion umkehren. |
| F18 [C] | Schlägt das automatische Speichern fehl (Speicher voll oder gesperrt), erfährt es niemand (`store.js:172`). Der Schlüssel enthält das Änderungsdatum: Eine erneut heruntergeladene, gleiche Datei gilt als neu (`store.js:163`). | Speicherstatus anzeigen („Gesichert 14:32“ oder Warnung). Datei über eine Prüfsumme des Inhalts erkennen. |
| F19 [R] | Die Warnung beim Schließen erscheint auch nach bloßem Wiederherstellen. Nach einem CSV-Export bleibt sie aus, obwohl sich aus CSV kein Projekt wiederherstellen lässt (`store.js:66`, `main.js:303`). | Nur warnen, wenn das automatische Speichern fehlgeschlagen ist. |
| F20 [R] | Entwürfe gehen beim Werkzeugwechsel (z. B. H zum Verschieben) und bei zu frühem Enter verloren (`canvas.js:80-87`, `:99-111`). | Entwurf beim Wechsel zu „Bewegen“ behalten, bei zu wenigen Punkten nicht löschen. |

## 5. Sicherheit und Datenschutz

**S1 · `legacy.html` nutzt eine angreifbare PDF.js-Version (P1).** Die Altversion ist öffentlich verlinkt und lädt PDF.js 3.11.174. Dafür ist eine Lücke bekannt, durch die eine präparierte PDF beliebiges JavaScript ausführen kann ([GHSA-wgrm-67xf-hhpq](https://github.com/advisories/GHSA-wgrm-67xf-hhpq)). `isEvalSupported: false` ist nicht gesetzt. Der Code liefe unter derselben Adresse wie die neue App und könnte deren gespeicherte Messungen lesen. Bibliotheken kommen zudem ohne Integritätsprüfung von cdnjs und esm.sh.
→ Altversion aus der Veröffentlichung nehmen oder auf das lokale PDF.js umstellen.

**S2 · „Alle Daten bleiben im Browser“ technisch absichern (P2).** Es gibt keine Content-Security-Policy. Eine Richtlinie mit `connect-src 'self'` verhindert Datenabfluss auch bei einem Fehler. `standalone.html` braucht wegen der `data:`-Module eine eigene Variante. Zusätzlich `isEvalSupported: false` setzen.

**S3 · Abhängigkeiten (P3).** Das lokale PDF.js 4.10.38 hat im npm-Audit keine bekannte Lücke, liegt aber zwei Hauptversionen zurück (aktuell 6.5.438). Weil es als Kopie in `vendor/` liegt, warnt kein Automatismus. `esbuild` 0.24 hat einen mittleren Befund, der nur den hier nicht genutzten Entwicklungsserver betrifft.
→ `pdfjs-dist` als Entwicklungsabhängigkeit führen und `vendor/` im Build daraus erzeugen.

**Positiv:** Dateinamen, Messnamen und Projektdaten gelangen nur über `textContent` oder `value` in die Seite. Projektdateien werden geprüft und bereinigt.

## 6. UI/UX-Prüfung

### Was gut funktioniert

Klare Aufteilung mit dem Plan im Mittelpunkt, durchgängige Tastenkürzel mit sichtbarer Beschriftung, auffällige Warnung bei fehlendem Maßstab, sichtbare Referenzlinie, Texte statt bloßer Fehlercodes. Der helle Modus hat gute Kontraste (Messfarben mindestens 5:1).

### Befunde

| Nr. | Prio | Befund | Vorschlag |
| --- | --- | --- | --- |
| U1 | P1 | **Dunkelmodus:** Helle Messlinien auf weißem Planpapier haben nur 1,8–2,1:1 Kontrast (Richtwert 3:1). | Messfarben nach dem Papier wählen: auf weißem Plan immer die dunklen Töne, dazu ein weißer Saum. |
| U2 | P1 | **1024 px:** CSV-Knopf und „Projekt laden“ sind rechts abgeschnitten (`styles.css:171-174`, Panel 280 px). | `.btn-row` auf `minmax(0, 1fr)` und Umbruch, oder Knöpfe untereinander. |
| U3 | P2 | **DXF-Maßstab:** Die Einheit steht oft in der Datei, trotzdem erscheint „Maßstab fehlt“. „Jetzt kalibrieren“ führt zum umständlicheren Weg über zwei Punkte. | Nach dem Laden direkt anbieten: „Einheit laut Datei: mm – übernehmen?“ |
| U4 | P2 | **Keine Plausibilitätsprüfung:** Eine Referenz mit 1:47 fällt nicht auf. | Ergebnis im Dialog anzeigen („entspricht 1:49,7 – meinten Sie 1:50?“) und eine Kontrollstrecke anbieten. |
| U5 | P2 | **Beschriftungen kleben am Rand:** Beim Hineinzoomen sammeln sich die Werte aller Messungen außerhalb des Bildes am Rand (`canvas.js:411`). | Nur sichtbare Messungen beschriften. |
| U6 | P2 | **Plan und Liste schwer zuzuordnen:** Im Plan steht nur der Wert. Ein Klick in der Liste zeigt die Messung nicht, wenn sie außerhalb liegt. | Namen mit anzeigen (abschaltbar), beim Klick zur Messung springen. |
| U7 | P2 | **Wenig Platz für die Liste:** Bei 768 px Höhe sind nur gut zwei Messungen sichtbar. Die Anzahl steht doppelt da. | Doppelte Kachel entfernen, Zeilen verdichten, Exporte in ein Menü. |
| U8 | P2 | **Touch ohne Hilfe:** Unter 900 px entfällt der Bedienhinweis. Beim Setzen verdeckt der Finger den Punkt, Zwischenwerte fehlen. | Lupe beim Halten, Zwischenwert auch ohne Zeiger, kurzer Hinweistext. |
| U9 | P2 | **Handy im Querformat:** Für den Plan bleiben 222 px Höhe, Bedienelemente verdecken ihn fast vollständig. | Kopfzeile bei geringer Höhe auf eine Zeile reduzieren, Leisten an den Rand. |
| U10 | P2 | **DXF-Hinweise sehen wie Fehler aus:** Jede nicht darstellbare Schraffur löst eine rote Meldung aus. | Orange Hinweisform mit aufklappbaren Details; Rot nur, wenn das Laden scheitert. |
| U11 | P3 | **Leerer Start:** Die große Fläche „Plan hier ablegen“ reagiert nicht auf Klick. Unten steht ein Zoom-Hinweis, obwohl kein Plan offen ist. | Fläche klickbar machen, zuletzt verwendete Pläne und Beispielplan dort anbieten. |
| U12 | P3 | **Dunkelmodus:** „Plan öffnen“ hebt sich nicht mehr als Hauptaktion ab (`styles.css:104` überschreibt `:106`). | `.btn:not(.primary)` verwenden. |
| U13 | P3 | **Messliste mobil:** Escape oder Tippen daneben schließt das Panel nicht. | Beides ergänzen, Fokus zurück auf den Auslöser. |
| U14 | P3 | **Projekt laden** geht erst mit geöffnetem Plan. Der Grund steht nirgends. | Projektdatei zuerst zulassen und dann nach dem Plan fragen. |
| U15 | P3 | **Texte:** „sind 1 Messung“, „1 Abschnitte“. | Einzahl korrekt bilden. |

![Dunkelmodus: helle Linien auf weißem Papier](docs/review/dunkel-kontrast.png)

![1024 px: Schaltflächen rechts abgeschnitten](docs/review/laptop-1024-abgeschnitten.png)

### Barrierefreiheit

axe-core meldet nur eine fehlende Hauptüberschrift (`h1`). Automatische Prüfungen sehen die Zeichenfläche aber nicht. Offen bleiben:

- Messen, Punkte verschieben und Plan verschieben gehen nicht per Tastatur. Pfeiltasten zum Verschieben und `+`/`−` zum Zoomen wären ein erster Schritt.
- Die Zeichenfläche ist als Bild ausgezeichnet (`role="img"`), obwohl sie bedienbar ist.
- Nach dem Löschen aus der Liste geht der Fokus verloren.
- Auf dem Mac löscht die Rücktaste keine ausgewählte Messung.

## 7. Technik und Auslieferung

- **Tests:** `store.js`, `canvas.js`, `pdf.js` und `main.js` haben keine Tests. Genau dort liegen F1–F5, F8 und F9. Empfohlen sind Browser-Tests für die Abläufe Kalibrieren, Messen, Neuladen, Seitenwechsel und Mobilansicht.
- **Workflow:** Tests laufen erst nach dem Push auf `main`, nicht für Pull Requests. Der Release-Job testet nicht und hängt `standalone.html` nicht an, obwohl das die Datei zum Weitergeben ist.
- **Build-Ergebnisse im Repository:** Jede Änderung legt rund 4 MB neu ab. Besser als Release-Anhang ausliefern; bis dahin im Workflow auf Abweichungen prüfen.
- **Leistung:** 150 000 DXF-Linien luden in 0,5 s und brauchten rund 21 ms je Bild, das ist noch flüssig. Bei jeder Mausbewegung wird aber alles neu gezeichnet. Für größere Pläne den Plan getrennt von den Messungen zeichnen und den Import in einen Worker verlegen.
- **PDF beim Verschieben:** Neu sichtbare Bereiche bleiben weiß, bis das Rendern endet [C]. Eine grobe Gesamtansicht im Hintergrund behebt das.
- **Offline:** Der Service Worker wartet immer zuerst auf das Netz, ohne Zeitgrenze [C]. Bei schwachem Baustellenempfang hängt der Start. Nach etwa 2–3 s auf den Cache ausweichen.
- **Struktur:** `main.js` bündelt Laden, Dialoge, Export und Tastatur; bei der nächsten Erweiterung aufteilen. Typprüfung über JSDoc und `tsc --checkJs` bringt ohne Umbau zusätzliche Sicherheit.

## 8. Sinnvolle Erweiterungen

Geordnet nach Nutzen für Aufmaß und Kalkulation in Kälte, Klima und Lüftung. Aufwand: **S** = eine Stelle, **M** = mehrere Module, **L** = neues Teilsystem.

### Zuerst

| Erweiterung | Nutzen | Aufwand |
| --- | --- | --- |
| **Gruppen und Kategorien** (z. B. Kältemittelleitung, Zuluft, Kondensat) mit Farbe und Zwischensumme | Aus einer Messliste wird ein verwertbares Aufmaß | M |
| **Zähl-Werkzeug** für Geräte, Auslässe, Ventile, Brandschutzklappen | Stückzahlen fehlen heute ganz | S |
| **Zuschläge**: Steigleitungen und Höhen je Verlauf, Verschnitt in Prozent | Der Plan zeigt nur die waagrechte Länge | M |
| **PDF-Export** mit eingezeichneten Messungen und Tabelle | Nachweis für Kunde, Akte und Baustelle | L |
| **Punkte einfügen und löschen** in bestehenden Messungen | Im Umsetzungsplan bereits als offen notiert | S |

### Danach

| Erweiterung | Nutzen | Aufwand |
| --- | --- | --- |
| **Umfang** und **Abzugsflächen** (Schacht, Öffnung) | Raumflächen realistisch ermitteln | S–M |
| **Excel-Export** (.xlsx) mit Blättern je Seite und Kategorie | Behebt auch die CSV-Probleme aus F14 | M |
| **Projektdatei mit eingebettetem Plan** | Weitergabe an Kollegen in einer Datei | M |
| **Übersicht aller Seiten** mit Gesamtsumme | Heute sieht man nur die aktuelle Seite | S |
| **DXF-Layer ein- und ausblenden** | Fachfremde Inhalte verbergen | M |
| **Fang auf PDF-Linien**, Schnitt- und Mittelpunkte | Genauer bei PDF, dem häufigeren Format | L |

### Später prüfen

- **Kanal- und Rohrdimensionen** je Verlauf, daraus Kanaloberfläche, Dämmfläche oder Rohrvolumen.
- **Übergabe an den F-Gas-Navigator:** Leitungslängen für die Füllmengenberechnung. Vorher klären, welche Eingaben dort möglich sind.
- **Zwei Planstände vergleichen**, um Änderungen und Mehrmengen zu sehen.
- **Passwortgeschützte PDFs** mit Kennworteingabe; heute werden sie nur abgelehnt.

Nicht empfohlen: Cloud-Speicherung oder Benutzerkonten. Die lokale Verarbeitung ist ein Vorteil bei vertraulichen Plänen.

## 9. Empfohlene Reihenfolge

1. **Fehlerkorrektur v0.3.1:** F1–F10, U1, U2 und S1. Für jeden Fehler zuerst ein Test, der ihn nachweist.
2. **Absicherung v0.3.2:** F11–F20, S2, Tests bei jedem Pull Request, `standalone.html` am Release.
3. **Praxistest:** Je fünf echte PDF- und DXF-Pläne mit bekannten Maßen nachmessen, dazu Handy, Tablet, Safari und Excel.
4. **Bedienung v0.4:** U3–U10.
5. **Aufmaß v0.5:** Kategorien, Zählen, Zuschläge, danach der PDF-Export.

Bis v0.3.1 sollten wichtige Messungen immer über „Projekt sichern“ als Datei abgelegt und Kontrollmaße im Plan nachgeprüft werden.
