/**
 * Test de fumée du site de démonstration construit (dist-site) :
 * sert le dossier en HTTP, ouvre la page en Chromium headless et
 * vérifie le contenu de démonstration — le fichier d'exemple est
 * chargé dans l'élément, la réécriture sans perte, le modèle, la
 * modification par update.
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

    const textOf = (id) => page.evaluate(
      (target) => document.getElementById(target)?.textContent ?? '',
      id);

    await page.goto(`http://127.0.0.1:${ port }/`);

    await page.waitForFunction(() =>
      Boolean(customElements.get('urban-sequence')));
    check('l’élément <urban-sequence> est défini', true);

    await page.waitForFunction(() =>
      (document.getElementById('editeur')
        ?.shadowRoot?.textContent ?? '').includes('chargé'));
    check('l’élément a chargé le fichier d’exemple (setSource)', true);

    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('sequenceDiagram'));
    const mermaid = await textOf('source-mermaid');
    check('la réécriture rend le Mermaid d’origine (ids compris)',
      mermaid.includes('%% @m-7f3a')
        && mermaid.includes('C->>A: Créer la commande'));

    check('le modèle est affiché (getModel)',
      (await textOf('modele')).includes('"kind": "message"'));

    check('l’annexe est exposée (getSource().extend)',
      (await textOf('source-annexe')).includes('"version": 1'));

    // update → urban-sequence-change → panneaux rafraîchis
    await page.click('#renommer');
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('(bis)'));
    check('update() réécrit la ligne touchée et émet le changement',
      (await textOf('source-mermaid'))
        .includes('C->>A: Créer la commande (bis)'));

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
