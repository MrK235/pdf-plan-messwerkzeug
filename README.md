# MELZER Plan-Messwerkzeug

Die veröffentlichte Anwendung ist unter <https://mrk235.github.io/pdf-plan-messwerkzeug/> erreichbar. Die vorherige Version bleibt unter <https://mrk235.github.io/pdf-plan-messwerkzeug/legacy.html> verfügbar.

## Lokal verwenden

`standalone.html` doppelklicken. Die Datei enthält PDF.js, den PDF-Worker und das Logo; ein lokaler Server und Node.js sind nicht erforderlich. PDF- und DXF-Dateien werden nur im Browser verarbeitet. (`index.html` lädt `vendor/` per URL und braucht einen Webserver.)

## PWA und Offline-Betrieb

Die GitHub-Pages-Version lässt sich über das Browsermenü installieren. Nach dem ersten Laden ist die App-Shell inklusive PDF.js offline verfügbar.

Die Lizenz der eingebetteten PDF.js-Dateien liegt unter `vendor/LICENSE`.

## Bedienung

- PDF oder DXF auf die Planfläche ziehen oder **Plan öffnen** wählen. Messungen und Maßstab werden pro Seite gespeichert, im Browser automatisch gesichert und beim erneuten Öffnen derselben Datei wiederhergestellt. **Projekt sichern/laden** schreibt bzw. liest eine JSON-Datei.
- **Kalibrieren (K):** Zwei Punkte einer bekannten Strecke anklicken (die Referenzlinie bleibt orange sichtbar) und die echte Länge in Metern eingeben. Alternativ im Maßstabsfeld der Kopfzeile den Papiermaßstab (z. B. `1:50` oder `1:1.000`, nur PDF) eingeben oder bei DXF die Zeichnungseinheit aus der Datei übernehmen. „Für alle Seiten übernehmen“ überträgt den Maßstab auf ein mehrseitiges PDF.
- **Strecke (S)**, **Verlauf (L)**, **Fläche (F):** Punkte anklicken. Verlauf und Fläche enden mit Enter, Doppelklick, **Fertig** (Touch) bzw. Klick auf den Startpunkt (Fläche). Rücktaste entfernt den letzten Punkt, Esc bricht ab. Shift rastet in 45°-Schritten ein; bei DXF rastet der Cursor auf Linienendpunkten ein (Alt schaltet das ab).
- **Auswählen (V):** Messung anklicken, Punkte ziehen, Entf löscht. **Strg+Z / Strg+Y** machen Änderungen rückgängig bzw. stellen sie wieder her.
- **Bewegen (H)**, Leertaste gehalten oder mittlere Maustaste verschiebt den Plan; Mausrad zoomt um den Zeiger, auf Touchgeräten zoomt/verschiebt man mit zwei Fingern. `0` passt den Plan ein.
- **CSV-Export** enthält alle kalibrierten Seiten mit Plan, Seite, Maßstab, Abschnitten und Summen (Semikolon, Dezimalkomma, BOM für Excel).
- Der Darstellungsmodus wechselt zwischen **Auto**, **Hell** und **Dunkel** (gemeinsamer Schlüssel `melzer-suite-theme` mit der übrigen MELZER-Suite).

## DXF-Unterstützung

LINE, LWPOLYLINE und POLYLINE (inkl. Bögen per Bulge), CIRCLE, ARC, ELLIPSE, SPLINE, TEXT/MTEXT, INSERT (verschachtelte Blöcke, Skalierung, Drehung, Felder) und DIMENSION (über den Block der Bemaßung) im Modellbereich; ausgeschaltete/eingefrorene Layer werden ausgeblendet, der Papierbereich ausgelassen, `$INSUNITS` wird gelesen. Alles andere (z. B. HATCH, LEADER) wird beim Import mit Anzahl gemeldet.

## Entwicklung

Der Quelltext liegt in `src/` (`template.html`, `styles.css`, `js/`). `index.html` und `standalone.html` sind **Build-Ergebnisse**:

```bash
npm ci
npm test        # Unit-Tests für Geometrie, CSV, DXF-Parser, Speicherung und Seitenwechsel
npm run build   # erzeugt index.html und standalone.html
```

Die GitHub-Action führt Tests und Build vor der Veröffentlichung aus. Voraussetzung: GitHub Pages ist im Repository (Einstellungen → Pages → Quelle „GitHub Actions“) aktiviert.

## Grenzen

Binäre DXF-Dateien, HATCH-Schraffuren und 3D-Elemente werden nicht dargestellt. Die Tests wurden in Chromium durchgeführt; eine Gegenprobe in Chrome/Edge auf dem Desktop (Doppelklick auf `standalone.html`) und mit echten Plänen steht aus. Details zur Planung stehen im [Umsetzungsplan](PLAN-OPTIMIERT.md).
