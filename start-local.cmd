@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte Node.js installieren und erneut starten.
  pause
  exit /b 1
)
echo Plan-Messwerkzeug startet lokal.
echo Browseradresse: http://127.0.0.1:8765/
echo Dieses Fenster waehrend der Nutzung geoeffnet lassen. Mit Strg+C beenden.
node serve.mjs
pause
