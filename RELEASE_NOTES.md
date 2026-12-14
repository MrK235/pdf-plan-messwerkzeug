# MELZER Plan-Messwerkzeug v0.3.0

- **PDF per Doppelklick:** `standalone.html` öffnet PDFs jetzt auch unter `file://` (Worker-Fallback, Lade-Timeout, verständliche Fehlermeldungen statt `alert()`).
- **Keine Datenverluste mehr:** Messungen und Maßstab werden pro Seite gehalten, automatisch im Browser gesichert, mit Rückfrage beim Planwechsel, Warnung beim Schließen sowie Rückgängig/Wiederholen und JSON-Projektdatei.
- **Kalibrierung:** Referenzlinie bleibt sichtbar, Eingabe von Maßstäben wie `1:50`, DXF-Einheit übernehmen, Warnzustand „Nicht kalibriert“.
- **Bearbeiten und Präzision:** Auswählen, Punkte verschieben, Entf, Rücktaste, Tastenkürzel, Shift-Ortho, Fang auf DXF-Punkte, Touch mit Zwei-Finger-Zoom und „Fertig“-Button.
- **DXF:** Blöcke (INSERT), Polylinienbögen, Ellipse, Spline, Text, Layer-Sichtbarkeit, Einheiten; nicht unterstützte Elemente werden gemeldet.
- **Oberfläche:** PDF-Seitenrand sichtbar, mobile Kopfzeile, eindeutige Symbole mit Tooltips, größere Schrift, kein Dark-Mode-Flackern, Barrierefreiheit (Toolbar, Dialog, Live-Status, Tastaturbedienung der Liste).
- **CSV:** Plan, Seite, Maßstab, Summen und sprechender Dateiname.
- **Entwicklung:** Quelltext in `src/`, Build-Skript, Unit-Tests, Service Worker mit PDF.js im Offline-Cache.
