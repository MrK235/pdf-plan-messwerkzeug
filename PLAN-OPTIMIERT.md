# Plan-Messwerkzeug · optimierter Umsetzungsplan

## Zielbild

Ein Messarbeitsplatz für PDF- und DXF-Pläne mit derselben visuellen Sprache wie `MELZER f-gas-navigator-standalone.html`. Der Plan steht im Mittelpunkt; Datei, Maßstab, Werkzeuge und Messstrecken bleiben jederzeit verständlich erreichbar. Der vorhandene Prototyp `plan-messwerkzeug.html` dient als Funktionsbasis. Sein helles Farbsystem und das Melzer-Logo wurden mit der Referenz abgeglichen.

## 1. Referenz verbindlich auswerten

Die lokale Referenz und den zugehörigen Projektordner wurden im Browser und im Quelltext geprüft. Das Designinventar:

| Bereich | Aus der MELZER-Referenz erfassen | Im Messwerkzeug anwenden |
| --- | --- | --- |
| Marke | Original-Logo mit Schriftzug „Kälte · Klima · Lüftung“ | Logo im Kopfbereich übernommen |
| Farben | Hell: Hintergrund `#f5f6f8`, Weiß `#fff`, Marineblau `#273a69`, Text `#4f5054`, Kontur `#e1e3e7`. Dunkel: Hintergrund `#0f141d`, Panel `#171e29`, Akzent `#9fb2db` | Auf beide Darstellungen übertragen |
| Typografie | Systemschrift mit Segoe UI; marineblaue Überschriften, graue Erläuterungen, kleine Oberzeilen | Auf Titel, Werte und Beschriftungen übertragen |
| Bausteine | Weiße Karten, dezente Schatten, blaue Auswahl, Statusfarben Grün/Orange/Rot | Auf Datei, Maßstab, Werkzeuge und Messliste übertragen |
| Rhythmus | Kopf mit blauer Oberkante, großzügige Kartenradien und klare Abstände | Auf Kopf und Seitenleisten übertragen |

Die Referenz wurde bei etwa 1265 px Breite im Browser angesehen. Das Messwerkzeug wurde in der schmalen In-App-Ansicht und rechnerisch bei 1366 × 768 geprüft. Die linke Seitenleiste wurde entfernt; Datei und Kalibrierstatus stehen in der Kopfzeile. Die Messliste bleibt auf breiten Ansichten rechts und wird auf schmalen Ansichten eingeblendet. Eine Sichtprüfung bei 1920 × 1080 sowie eine Prüfung mit echten DXF-Plänen stehen noch aus.

Der Darstellungsmodus folgt dem Navigator: **Auto → Hell → Dunkel**. Auto folgt der Systemeinstellung; die gewählte Option bleibt nach dem Neuladen erhalten. Helle und dunkle Ansicht sowie die schmale Messliste wurden im Browser visuell geprüft.

## 2. Interaktion präzise festlegen

1. **Import:** PDF oder DXF auf die Zeichenfläche ziehen oder über den Dateidialog öffnen. Dateityp, Seitennummer und Importfehler klar anzeigen. Ein neuer Plan erhält eine eigene Messsitzung.
2. **Navigation:** Mausrad zoomt um den Mauszeiger; Ziehen im Handmodus oder mit gehaltener Leertaste verschiebt. `Fit` zeigt die ganze Zeichnung, `100 %` stellt eine definierte Ansicht her. Zoom und Pan dürfen gesetzte Punkte nicht verschieben.
3. **Kalibrierung:** Zwei Punkte wählen, sichtbare Referenzlinie prüfen, tatsächliche Länge in Metern eingeben. Null und negative Werte verhindern. Maßstab und verwendete Referenz in der Seitenleiste zeigen. Erneute Kalibrierung berechnet alle Messwerte sofort neu.
4. **Einzelstrecke:** Start- und Endpunkt setzen. Live-Vorschau mit Länge; nach dem zweiten Klick als Messstrecke speichern.
5. **Verlauf:** Jeder Klick setzt einen Eckpunkt. Enter oder Doppelklick beendet; Backspace entfernt den letzten Punkt; Esc bricht ab. Die Seitenleiste zeigt Gesamtlänge und jeden Abschnitt zwischen zwei Eckpunkten.
6. **Bearbeiten:** Messstrecken auswählen, benennen, löschen und nachträglich Punkte korrigieren. Eine versehentliche Aktion muss rückgängig gemacht werden können.
7. **Ausgabe:** Messliste als CSV exportieren; zusätzlich Projektzustand mit Datei-/Seitenbezug, Kalibrierung und Messpunkten als JSON sichern und laden.

## 3. Technische Struktur

- Alle Messpunkte liegen in **Plan- bzw. Dokumentkoordinaten**. Zoom und Pan ändern nur die Darstellung. Längen ergeben sich aus Punktabständen × Kalibrierfaktor. Das vermeidet Maßabweichungen beim Navigieren.
- Kalibrierung und Messungen werden je PDF-Seite oder DXF-Zeichnung gespeichert. Ein Seitenwechsel darf bereits erfasste Messungen nicht vernichten.
- PDF.js rendert den sichtbaren Ausschnitt bei jedem Zoom- oder Pan-Ende neu in der passenden Auflösung. Der Grundriss wurde bei 230 % im Browser angesehen. Laufende Renderaufträge werden beim nächsten Zoom abgebrochen, damit die Bedienung flüssig bleibt.
- Der DXF-Importer muss neben LINE und LWPOLYLINE auch POLYLINE, ARC, CIRCLE sowie BLOCK/INSERT, ELLIPSE und SPLINE korrekt behandeln oder nicht unterstützte Elemente ausdrücklich melden. DXF-Einheiten, verschachtelte Blöcke und Bögen in Polylinien sind gesondert zu prüfen.
- Dateiparsen und schweres Rendering laufen außerhalb der unmittelbaren Zeigerinteraktion. Canvas-Neuzeichnungen werden auf Animation Frames begrenzt. Mess-Overlays bleiben auch bei großen Dateien flüssig.
- PDF.js und sein Worker liegen lokal unter `vendor/`. `start-local.cmd` startet den lokalen Node-Server; der PDF-Import benötigt kein CDN und kein Internet.

## 4. Layout für PC und Laptop

- **Ab 1440 px:** Planfläche mit linker Projekt-/Kalibrierleiste und rechter Messliste; Werkzeuge nahe der Zeichenfläche.
- **1024–1439 px:** schmalere Seitenleisten, kompaktere Werkzeugtexte, weiterhin große nutzbare Planfläche.
- **Unter 1024 px:** Projekt- und Messliste als umschaltbare Panels; keine feste Mindestbreite, die horizontales Scrollen erzwingt.
- Bedienziele, Kontrast, Fokuszustände und Tastaturkürzel bleiben in allen Größen erkennbar.

## 5. Abnahme

| Fall | Erwartetes Ergebnis |
| --- | --- |
| Bekannte Strecke 10,00 m kalibrieren | Anzeige einer gleich langen neuen Strecke: 10,00 m, unabhängig vom Zoom |
| Verlauf mit vier Eckpunkten | Drei Abschnittslängen und korrekte Summe in der Seitenleiste |
| Pan/Zoom während Messung | Bereits gesetzte Punkte bleiben deckungsgleich mit dem Plan |
| PDF mit mehreren Seiten | Messungen und Maßstab bleiben pro Seite erhalten |
| DXF mit Blockreferenzen und Bögen | Geometrie vollständig sichtbar oder klare Meldung über fehlende Unterstützung |
| Große Datei | Zeigerinteraktion bleibt flüssig; Laden und Rendering zeigen einen Status |
| Browser-Neustart nach Projektsicherung | Kalibrierung, Namen und Messstrecken lassen sich wiederherstellen |
| Referenzvergleich | Farben, Schriften, Abstände und Bausteine sind anhand der MELZER-Datei sichtbar abgeglichen |

## Aktueller Prototyp und nächste Reihenfolge

`plan-messwerkzeug.html` enthält Drag and Drop, PDF-/Basis-DXF-Anzeige, Kalibrierung, Zoom/Pan, Einzel- und Verlaufsmessung, Abschnittsliste und CSV-Export. Logo, beide Farbmodi und Stil der Bedienelemente sind an den Navigator angepasst; im Dark Mode sitzt das invertierte Logo wie in der Referenz auf einem blauen Rahmen. Die nächsten Änderungen in sinnvoller Reihenfolge: **(1)** Projektzustand und PDF-Seiten erhalten, **(2)** DXF-Vollständigkeit verbessern, **(3)** Punktbearbeitung und Rückgängig, **(4)** visueller und funktionaler Browserdurchgang mit echten DXF-Plänen.
