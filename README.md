# MELZER Plan-Messwerkzeug

Die veröffentlichte Anwendung ist unter <https://mrk235.github.io/pdf-plan-messwerkzeug/> erreichbar. Die vorherige Version bleibt unter <https://mrk235.github.io/pdf-plan-messwerkzeug/legacy.html> verfügbar.

## Lokal verwenden

`standalone.html` doppelklicken. Die Datei enthält PDF.js, den PDF-Worker und das Logo; ein lokaler Server und Node.js sind nicht erforderlich. PDF- und DXF-Dateien werden nur im Browser verarbeitet.

## PWA und Offline-Betrieb

Die GitHub-Pages-Version unter <https://mrk235.github.io/pdf-plan-messwerkzeug/> lässt sich über das Browsermenü installieren. Nach dem ersten Laden ist die App-Shell offline verfügbar. Die lokale HTML-Datei läuft direkt per Doppelklick.

Die Lizenz der eingebetteten PDF.js-Dateien liegt unter `vendor/LICENSE`.

## Bedienung

- PDF oder DXF auf die Planfläche ziehen oder **Plan öffnen** wählen.
- **Kalibrieren:** Zwei Punkte einer bekannten Strecke anklicken und die echte Länge in Metern eingeben. Status und Referenz stehen in der Kopfzeile.
- **Strecke:** Zwei Punkte anklicken. **Verlauf:** Eckpunkte anklicken, mit Enter oder Doppelklick abschließen. Escape bricht die aktuelle Eingabe ab.
- Mausrad zoomt um den Mauszeiger; im Handmodus oder mit gehaltener Leertaste lässt sich der Plan verschieben. PDF-Seiten werden nach Zoom und Verschieben im sichtbaren Ausschnitt neu gerendert.
- Die Messliste rechts zeigt Gesamtlänge und einzelne Abschnitte. Sie lässt sich auf schmalen Ansichten über das Listensymbol einblenden.
- Der Darstellungsmodus wechselt zwischen **Auto**, **Hell** und **Dunkel** und wird im Browser gespeichert.

## Grenzen des aktuellen Stands

Der DXF-Importer verarbeitet LINE, LWPOLYLINE, POLYLINE, CIRCLE und ARC im ENTITIES-Bereich. BLOCK/INSERT, SPLINE und ELLIPSE sind noch nicht umgesetzt. Messungen werden beim Wechsel der PDF-Seite derzeit zurückgesetzt. Details dazu stehen im [Umsetzungsplan](PLAN-OPTIMIERT.md).
