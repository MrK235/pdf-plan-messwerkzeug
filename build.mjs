// Baut aus src/ die beiden ausgelieferten Dateien:
//   index.html      – kompakt, lädt vendor/ und Logo per URL (GitHub Pages, PWA)
//   standalone.html – eine einzige Datei mit PDF.js, Worker und Logo (Doppelklick, kein Server)
// Aufruf: npm run build
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const read = (p, enc) => readFile(new URL(p, import.meta.url), enc);
const b64 = async p => (await read(p)).toString('base64');

const bundle = await build({
  entryPoints: [new URL('./src/js/main.js', import.meta.url).pathname],
  bundle: true, format: 'esm', write: false, target: 'es2022', legalComments: 'none',
});
const script = bundle.outputFiles[0].text.replaceAll('</script', '<\\/script');
const styles = await read('./src/styles.css', 'utf8');
const template = await read('./src/template.html', 'utf8');

const fill = (vars) => Object.entries(vars).reduce((html, [k, v]) => html.replace(`{{${k}}}`, () => v), template);
const banner = '<!-- GENERIERT aus src/ per "npm run build" – nicht von Hand bearbeiten. -->\n';

const index = fill({
  HEAD_LINKS: '<link rel="manifest" href="./manifest.webmanifest">\n  <link rel="icon" href="./icon.svg" type="image/svg+xml">',
  STYLES: styles, LOGO: './melzer-logo.png', PDFJS_DATA: '', SCRIPT: script,
});

const svg = await read('./icon.svg', 'utf8');
const standalone = fill({
  HEAD_LINKS: `<link rel="icon" href="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" type="image/svg+xml">`,
  STYLES: styles,
  LOGO: 'data:image/png;base64,' + await b64('./melzer-logo.png'),
  PDFJS_DATA: `<script id="pdfjs-main-b64" type="text/plain">${await b64('./vendor/pdf.mjs')}</script>\n` +
              `<script id="pdfjs-worker-b64" type="text/plain">${await b64('./vendor/pdf.worker.mjs')}</script>`,
  SCRIPT: script,
});

const withBanner = html => html.replace('<!doctype html>\n', '<!doctype html>\n' + banner);
await writeFile(new URL('./index.html', import.meta.url), withBanner(index));
await writeFile(new URL('./standalone.html', import.meta.url), withBanner(standalone));
console.log(`index.html ${(index.length / 1024).toFixed(0)} KB · standalone.html ${(standalone.length / 1024 / 1024).toFixed(1)} MB`);
