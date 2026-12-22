// PDF.js laden und Seiten rendern. Planeinheit = PDF-Punkt (1/72 Zoll).
import { MM_PER_PDF_POINT } from './geometry.js';

const LOAD_TIMEOUT_MS = 45000;
let pdfjsPromise = null;

const b64Source = id => document.getElementById(id)?.textContent.trim() || '';
const dataUrl = b64 => 'data:text/javascript;base64,' + b64;

function b64ToBlobUrl(b64) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
}

/**
 * Lädt PDF.js. Standalone: Quelltext steckt als Base64 in der Datei.
 * Unter file:// (Herkunft „null“) lässt Chrome/Edge keine Worker aus blob:-URLs zu und
 * PDF.js würde ohne Fehlermeldung warten – daher dort direkt der Hauptthread-Worker.
 */
export function loadPdfjs() {
  pdfjsPromise ??= (async () => {
    const mainB64 = b64Source('pdfjs-main-b64');
    const workerB64 = b64Source('pdfjs-worker-b64');
    const mainUrl = mainB64 ? dataUrl(mainB64) : new URL('./vendor/pdf.mjs', document.baseURI).href;
    let pdfjs;
    try {
      pdfjs = await import(mainUrl);
    } catch (err) {
      if (location.protocol === 'file:' && !mainB64) {
        throw new Error('PDFs lassen sich aus dieser Datei lokal nicht öffnen. Bitte standalone.html verwenden oder die Seite über http(s) aufrufen.');
      }
      throw err;
    }
    if (workerB64) {
      if (location.protocol === 'file:') globalThis.pdfjsWorker = await import(dataUrl(workerB64));
      else pdfjs.GlobalWorkerOptions.workerSrc = b64ToBlobUrl(workerB64);
    } else {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', document.baseURI).href;
    }
    return pdfjs;
  })();
  pdfjsPromise.catch(() => { pdfjsPromise = null; });
  return pdfjsPromise;
}

/** Verständliche deutsche Meldung zu PDF.js-Fehlern. */
export function pdfErrorMessage(err) {
  switch (err?.name) {
    case 'PasswordException': return 'Die PDF ist passwortgeschützt und kann nicht geöffnet werden.';
    case 'InvalidPDFException': return 'Die Datei ist keine gültige oder eine beschädigte PDF.';
    case 'MissingPDFException': return 'Die PDF-Datei wurde nicht gefunden.';
    case 'UnexpectedResponseException': return 'Die PDF-Datei konnte nicht gelesen werden.';
    default: return err?.message || 'Unbekannter Fehler beim Öffnen der PDF.';
  }
}

export class PdfView {
  constructor({ getView, getSize, onRaster }) {
    this.getView = getView;     // () => { zoom, ox, oy }
    this.getSize = getSize;     // () => { w, h } (CSS-Pixel der Planfläche)
    this.onRaster = onRaster;   // () => void
    this.pdf = null;
    this.page = 1;
    this.pageRequest = 0;       // zuletzt angeforderter Seitenwechsel
    this.canvas = null;         // gerenderter Ausschnitt (transparent außerhalb der Seite)
    this.raster = null;         // { x, y, width, height } in Planeinheiten
    this.revision = 0;
    this.task = null;
    this.timer = 0;
  }

  async open(file, onProgress) {
    const pdfjs = await loadPdfjs();
    const data = new Uint8Array(await file.arrayBuffer());
    const task = pdfjs.getDocument({ data });
    if (onProgress) task.onProgress = ({ loaded, total }) => total && onProgress(loaded / total);
    let timer;
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => { task.destroy(); rej(new Error('Zeitüberschreitung: Die PDF konnte nicht geöffnet werden.')); }, LOAD_TIMEOUT_MS);
    });
    try {
      const pdf = await Promise.race([task.promise, timeout]);
      await this.close();
      this.pdf = pdf;
    } finally { clearTimeout(timer); }
    return { numPages: this.pdf.numPages, unitMm: MM_PER_PDF_POINT };
  }

  async close() {
    this.cancel();
    this.pageRequest++;
    this.canvas = this.raster = null;
    const old = this.pdf;
    this.pdf = null;
    try { await old?.destroy(); } catch {}
  }

  cancel() {
    clearTimeout(this.timer);
    this.revision++;
    this.task?.cancel();
    this.task = null;
  }

  /**
   * Wechselt die Seite und liefert deren Größe in Planeinheiten – oder null, wenn inzwischen
   * eine andere Seite angefordert wurde. Bis zum Erfolg bleibt die bisherige Seite aktiv.
   */
  async setPage(n) {
    const request = ++this.pageRequest;
    let page;
    try { page = await this.pdf.getPage(n); } catch (err) {
      if (request !== this.pageRequest) return null;
      throw err;
    }
    if (request !== this.pageRequest) return null;
    this.cancel();
    this.page = n;
    this.canvas = this.raster = null;
    const vp = page.getViewport({ scale: 1 });
    return { width: vp.width, height: vp.height };
  }

  schedule() {
    if (!this.pdf) return;
    clearTimeout(this.timer);
    const rev = ++this.revision;
    this.task?.cancel();
    this.timer = setTimeout(() => this.render(rev).catch(err => {
      if (rev === this.revision && err?.name !== 'RenderingCancelledException') console.error(err);
    }), 140);
  }

  async render(rev = ++this.revision) {
    const n = this.page;
    const page = await this.pdf.getPage(n);
    if (rev !== this.revision) return;
    const { zoom, ox, oy } = this.getView(), { w, h } = this.getSize();
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * dpr));
    c.height = Math.max(1, Math.ceil(h * dpr));
    const task = page.render({
      canvasContext: c.getContext('2d'),
      viewport: page.getViewport({ scale: zoom * dpr }),
      transform: [1, 0, 0, 1, ox * dpr, oy * dpr],
      background: 'rgba(0,0,0,0)',   // transparent: die weiße Seite zeichnet die App selbst
    });
    this.task = task;
    try { await task.promise; } finally { if (this.task === task) this.task = null; }
    if (rev !== this.revision || n !== this.page) return;
    this.canvas = c;
    this.raster = { x: -ox / zoom, y: -oy / zoom, width: w / zoom, height: h / zoom };
    this.onRaster();
  }
}
