# MELZER Plan-Messwerkzeug

Die veröffentlichte Anwendung ist unter <https://mrk235.github.io/pdf-plan-messwerkzeug/> erreichbar. Die vorherige Version bleibt unter <https://mrk235.github.io/pdf-plan-messwerkzeug/legacy.html> verfügbar.

## Lokal starten

1. `start-local.cmd` doppelklicken. Das Fenster während der Nutzung geöffnet lassen.
2. Im Browser `http://127.0.0.1:8765/` öffnen.

Alternativ im Projektordner `node serve.mjs` ausführen und dieselbe Adresse öffnen. Node.js muss lokal installiert sein. Der Server lauscht nur auf `127.0.0.1`; PDF.js und sein Worker liegen unter `vendor/` und werden ohne Internet geladen. PDF- und DXF-Dateien bleiben im Browser und werden nicht an einen Server hochgeladen.

Die Lizenz der lokal mitgelieferten PDF.js-Dateien liegt unter `vendor/LICENSE`.

## Bedienung

- PDF oder DXF auf die Planfläche ziehen oder **Plan öffnen** wählen.
- **Kalibrieren:** Zwei Punkte einer bekannten Strecke anklicken und die echte Länge in Metern eingeben. Status und Referenz stehen in der Kopfzeile.
- **Strecke:** Zwei Punkte anklicken. **Verlauf:** Eckpunkte anklicken, mit Enter oder Doppelklick abschließen. Escape bricht die aktuelle Eingabe ab.
- Mausrad zoomt um den Mauszeiger; im Handmodus oder mit gehaltener Leertaste lässt sich der Plan verschieben. PDF-Seiten werden nach Zoom und Verschieben im sichtbaren Ausschnitt neu gerendert.
- Die Messliste rechts zeigt Gesamtlänge und einzelne Abschnitte. Sie lässt sich auf schmalen Ansichten über das Listensymbol einblenden.
- Der Darstellungsmodus wechselt zwischen **Auto**, **Hell** und **Dunkel** und wird im Browser gespeichert.

## Grenzen des aktuellen Stands

Der DXF-Importer verarbeitet LINE, LWPOLYLINE, POLYLINE, CIRCLE und ARC im ENTITIES-Bereich. BLOCK/INSERT, SPLINE und ELLIPSE sind noch nicht umgesetzt. Messungen werden beim Wechsel der PDF-Seite derzeit zurückgesetzt. Details dazu stehen im [Umsetzungsplan](PLAN-OPTIMIERT.md).
