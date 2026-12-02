/**
 * Test de fumée du site de démonstration construit (dist-site) :
 * sert le dossier en HTTP, ouvre la page en Chromium headless et
 * vérifie le contenu de démonstration — l'élément s'affiche, le
 * fichier d'exemple et son annexe sont montrés.
 *
 * Usage : node scripts/smoke-site.mjs [dist-site]
 */

import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = process.argv[2] ?? 'dist-site';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.mmd': 'text/plain', '.yaml': 'text/yaml', '.map': 'application/json'
};

const server = http.createServer((request, response) => {
  let relative = decodeURIComponent(request.url.split('?')[0]);
  if (relative.endsWith('/')) {
    relative += 'index.html';
  }
  try {
    const data = readFileSync(path.join(ROOT, relative));
    response.setHeader('content-type',
      MIME[path.extname(relative)] ?? 'application/octet-stream');
    response.end(data);
  } catch {
    response.statusCode = 404;
    response.end('not found');
  }
});

const failures = [];
const check = (label, ok) => {
  console.log((ok ? 'ok  ' : 'FAIL') + ' — ' + label);
  if (!ok) {
    failures.push(label);
  }
};

server.listen(0, async () => {
  const port = server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [ '--no-sandbox' ]
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 }
    });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));

    await page.goto(`http://127.0.0.1:${ port }/`);

    await page.waitForFunction(() =>
      Boolean(customElements.get('urban-sequence')));
    check('l’élément <urban-sequence> est défini', true);

    await page.waitForFunction(() =>
      (document.getElementById('editeur')
        ?.shadowRoot?.textContent ?? '').includes('urban-sequence'));
    check('l’élément affiche son texte d’attente', true);

    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('sequenceDiagram'));
    check('le fichier d’exemple .mmd est affiché',
      (await page.evaluate(() =>
        document.getElementById('source-mermaid').textContent))
        .includes('%% @m-7f3a'));

    check('l’annexe .extend.yaml est affichée',
      (await page.evaluate(() =>
        document.getElementById('source-annexe').textContent))
        .includes('version: 1'));

    check('aucune erreur JavaScript sur la page', pageErrors.length === 0);
    if (pageErrors.length > 0) {
      console.log('   erreurs :', pageErrors.slice(0, 3).join(' // '));
    }
  } catch (error) {
    failures.push('exception : ' + error);
    console.error(error);
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length > 0) {
    console.error(`\n${ failures.length } échec(s)`);
    process.exit(1);
  }
  console.log('\nsmoke du site : tout passe');
});
