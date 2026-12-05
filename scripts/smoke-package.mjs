/**
 * Test de garde du paquet publié : le module construit
 * (dist/urban-sequence.js, celui qui part dans la roue PyPI) doit se
 * charger dans une page VIERGE — servie brute, sans bundler, sans
 * aucun script préalable — exactement comme chez un hôte qui fait
 * `urban_sequence.mount(app, "/api/sequence")`.
 *
 * Vérifie : l'élément <urban-sequence> se définit, le texte d'attente
 * s'affiche dans le Shadow DOM, aucune erreur console, aucun
 * avertissement de développement de React (les dépendances tournent
 * en production), et getExportCapabilities() rend exactement le
 * fichier jumeau export-capabilities.json (standard d'export urban-*),
 * y compris sur un élément jamais attaché.
 *
 * Usage : node scripts/smoke-package.mjs [dist]
 */

import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const DIST = process.argv[2] ?? 'dist';

const PAGE = `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><title>page vierge</title>
<link rel="stylesheet" href="/urban-sequence.css"></head>
<body>
  <urban-sequence style="width:800px;height:400px;display:block"></urban-sequence>
  <script type="module" src="/urban-sequence.js"></script>
</body>
</html>`;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.map': 'application/json', '.json': 'application/json'
};

const server = http.createServer((request, response) => {
  const url = decodeURIComponent(request.url.split('?')[0]);
  if (url === '/') {
    response.setHeader('content-type', 'text/html');
    response.end(PAGE);
    return;
  }
  try {
    const data = readFileSync(path.join(DIST, url));
    response.setHeader('content-type',
      MIME[path.extname(url)] ?? 'application/octet-stream');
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
      viewport: { width: 1200, height: 700 }
    });
    const pageErrors = [];
    const consoleIssues = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    page.on('console', (message) => {
      const text = message.text();
      const url = message.location()?.url ?? '';
      // le favicon n'est pas servi par la page vierge : 404 attendu
      if (/favicon\.ico/.test(url + ' ' + text)) {
        return;
      }
      if (message.type() === 'error'
        || /not supported in production|development build|react.dev\/link/i
          .test(text)) {
        consoleIssues.push(text + ' [' + url + ']');
      }
    });

    await page.goto(`http://127.0.0.1:${ port }/`);
    await page.waitForTimeout(2000);

    const defined = await page.evaluate(() =>
      Boolean(customElements.get('urban-sequence')));
    check('l’élément <urban-sequence> se définit sur une page vierge',
      defined);

    check('aucune erreur JavaScript au chargement', pageErrors.length === 0);
    if (pageErrors.length > 0) {
      console.log('   erreurs :', pageErrors.slice(0, 3).join(' // '));
    }

    if (defined) {
      await page.waitForFunction(() =>
        (document.querySelector('urban-sequence')
          ?.shadowRoot?.textContent ?? '').includes('urban-sequence'));
      check('le texte d’attente s’affiche dans le Shadow DOM', true);
    } else {
      check('le texte d’attente s’affiche dans le Shadow DOM', false);
    }

    const capabilities = await page.evaluate(async () => {
      const file = await (await fetch('/export-capabilities.json')).json();
      const detached = document.createElement('urban-sequence');
      const fromElement = await detached.getExportCapabilities();
      return { same: JSON.stringify(file) === JSON.stringify(fromElement),
        version: fromElement.component.version };
    });
    const { version } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    check('export-capabilities.json = getExportCapabilities() (élément '
      + 'jamais attaché)', capabilities.same);
    check(`capacités d’export à la version du paquet (${ version })`,
      capabilities.version === version);

    await page.waitForTimeout(1000);
    check('aucun avertissement de développement (React en production)',
      consoleIssues.length === 0);
    if (consoleIssues.length > 0) {
      console.log('   console :', consoleIssues.slice(0, 3).join(' // '));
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
  console.log('\nsmoke du paquet : tout passe');
});
