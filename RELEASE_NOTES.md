# MELZER Plan-Messwerkzeug v0.3.1

Fehlerkorrekturen aus dem [Code-Review](CODE-REVIEW.md):

- **Datensicherheit:** Escape oder Neuladen bei der Frage nach gespeicherten Messungen löscht nichts mehr. Ein Maßstab ohne Messungen wird ebenfalls wiederhergestellt.
- **Messwerte:** Anklicken eines Endpunkts verschiebt ihn nicht mehr. `1:1.000` wird als 1:1000 gelesen, mehrdeutige Längen wie `1.200` und Maßstäbe unter 1:5 werden nachgefragt. Überkreuzte Flächen sind rot markiert und zählen weder in der Summe noch im CSV.
- **Seitenwechsel:** Messungen landen auch bei schnellem Blättern auf der angezeigten Seite.
- **DXF:** „Einpassen“ und Zoom funktionieren unabhängig von Einheit und Plangröße; 100 % bedeutet bei DXF „eingepasst“. Gespeicherte Messungen passen weiterhin.
- **Darstellung:** Dialoge auf Handy und Tablet liegen im Bild, Knöpfe sind bei 1024 px nicht mehr abgeschnitten, Messlinien sind im Dunkelmodus gut lesbar, und ein Wechsel auf einen Monitor mit anderer Skalierung verschiebt den Plan nicht mehr.
- **Sicherheit:** In `legacy.html` ist der Angriffsweg über präparierte PDFs (GHSA-wgrm-67xf-hhpq) abgeschaltet.

# MELZER Plan-Messwerkzeug v0.3.0

- **PDF per Doppelklick:** `standalone.html` öffnet PDFs jetzt auch unter `file://` (Worker-Fallback, Lade-Timeout, verständliche Fehlermeldungen statt `alert()`).
- **Keine Datenverluste mehr:** Messungen und Maßstab werden pro Seite gehalten, automatisch im Browser gesichert, mit Rückfrage beim Planwechsel, Warnung beim Schließen sowie Rückgängig/Wiederholen und JSON-Projektdatei.
- **Kalibrierung:** Referenzlinie bleibt sichtbar, Eingabe von Maßstäben wie `1:50`, DXF-Einheit übernehmen, Warnzustand „Nicht kalibriert“.
- **Bearbeiten und Präzision:** Auswählen, Punkte verschieben, Entf, Rücktaste, Tastenkürzel, Shift-Ortho, Fang auf DXF-Punkte, Touch mit Zwei-Finger-Zoom und „Fertig“-Button.
- **DXF:** Blöcke (INSERT), Polylinienbögen, Ellipse, Spline, Text, Layer-Sichtbarkeit, Einheiten; nicht unterstützte Elemente werden gemeldet.
- **Oberfläche:** PDF-Seitenrand sichtbar, mobile Kopfzeile, eindeutige Symbole mit Tooltips, größere Schrift, kein Dark-Mode-Flackern, Barrierefreiheit (Toolbar, Dialog, Live-Status, Tastaturbedienung der Liste).
- **CSV:** Plan, Seite, Maßstab, Summen und sprechender Dateiname.
- **Entwicklung:** Quelltext in `src/`, Build-Skript, Unit-Tests, Service Worker mit PDF.js im Offline-Cache.
