# MELZER Plan-Messwerkzeug v0.1.0

Erste Veröffentlichung des überarbeiteten PDF- und DXF-Messwerkzeugs.

- Pläne lokal im Browser öffnen oder per Drag and Drop ablegen.
- Maßstab über eine bekannte Strecke kalibrieren.
- Einzelstrecken und Verläufe über mehrere Eckpunkte messen; Abschnitte und Summe in der Messliste anzeigen und als CSV exportieren.
- PDF-Ansicht nach Zoom und Verschieben im sichtbaren Ausschnitt scharf neu rendern.
- Helle, dunkle und automatische Darstellung im Stil des MELZER F-Gase Navigators.
- PDF.js samt Worker lokal mitliefern; Start ohne Internet über `start-local.cmd` und Node.js.
- Vorherige Version unter `legacy.html` erreichbar lassen.

Bekannte Grenzen: Der DXF-Importer unterstützt derzeit LINE, LWPOLYLINE, POLYLINE, CIRCLE und ARC. Messungen und Kalibrierung werden beim Wechsel einer PDF-Seite noch zurückgesetzt.
