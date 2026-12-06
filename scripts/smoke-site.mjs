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

    await page.waitForFunction(() => {
      const svg = document.getElementById('editeur')
        ?.shadowRoot?.querySelector('svg');
      return Boolean(svg)
        && svg.textContent.includes('Créer la commande');
    });
    check('l’élément dessine le fichier d’exemple (setSource → SVG)', true);

    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('sequenceDiagram'));
    const mermaid = await textOf('source-mermaid');
    check('la réécriture rend le Mermaid d’origine (ids compris)',
      mermaid.includes('%% @m-7f3a')
        && mermaid.includes('C->>A: Créer la commande'));

    await page.click('[data-onglet="modele"]');
    check('le modèle est affiché dans son onglet (getModel)',
      (await textOf('modele')).includes('"kind": "message"')
        && await page.isVisible('#modele'));
    await page.click('[data-onglet="mermaid"]');

    // le diagramme descend jusqu'en bas de la fenêtre
    check('le composant s’étend jusqu’en bas de la fenêtre',
      await page.evaluate(() =>
        window.innerHeight - document.getElementById('editeur')
          .getBoundingClientRect().bottom < 40));

    // séparateur : au clavier, la colonne du composant s'élargit
    const editorWidth = () => page.evaluate(() =>
      document.getElementById('editeur').getBoundingClientRect().width);
    const before = await editorWidth();
    await page.focus('#separateur');
    await page.keyboard.press('Shift+ArrowRight');
    check('le séparateur redimensionne le diagramme et les onglets',
      await editorWidth() > before + 50);
    await page.dblclick('#separateur');

    check('l’annexe est exposée (getSource().extend)',
      (await textOf('source-annexe')).includes('"version": 1'));

    const clickItem = (id) => page.evaluate((target) => {
      document.getElementById('editeur').shadowRoot
        .querySelector(`g[data-item-id="${ target }"]`)
        .dispatchEvent(new MouseEvent('click', {
          bubbles: true, composed: true, cancelable: true
        }));
    }, id);

    // la boîte à outils ne recouvre pas le dessin
    check('la boîte à outils est au-dessus du dessin, sans le recouvrir',
      await page.evaluate(() => {
        const root = document.getElementById('editeur').shadowRoot;
        const bar = root.querySelector('.us-editbar')
          .getBoundingClientRect();
        const svg = root.querySelector('svg').getBoundingClientRect();
        return bar.bottom <= svg.top + 1;
      }));

    // sélection : grille de l'hôte dans l'onglet Propriétés
    // (preventDefault → pas de fenêtre intégrée sur le dessin)
    await clickItem('m-7f3a');
    await page.waitForFunction(() =>
      !document.querySelector('[data-panneau="proprietes"]').hidden
      && (document.getElementById('grille').textContent ?? '')
        .includes('Message'));
    check('le clic ouvre l’onglet Propriétés avec la grille de l’hôte',
      await page.evaluate(() =>
        !document.getElementById('editeur').shadowRoot
          .querySelector('.urban-sequence-props')));

    // la grille modifie par apply() : le Mermaid suit
    await page.evaluate(() => {
      const input = [ ...document.querySelectorAll('#grille input') ]
        .find((node) => node.value === 'Créer la commande');
      input.value = 'Passer la commande';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('C->>A: Passer la commande'));
    check('la grille modifie le diagramme par apply()', true);
    await page.evaluate(() => {
      const input = [ ...document.querySelectorAll('#grille input') ]
        .find((node) => node.value === 'Passer la commande');
      input.value = 'Créer la commande';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('C->>A: Créer la commande'));

    // gestes à la vraie souris : tout le dessin visible, quelle que
    // soit la fenêtre (les polices, donc la hauteur, varient d'une
    // machine à l'autre)
    await page.evaluate(() => document.getElementById('editeur').fit('all'));
    await page.waitForTimeout(100);

    // lasso à la vraie souris (capture du pointeur comprise)
    const block = await page.evaluate(() => {
      const r = document.getElementById('editeur').shadowRoot
        .querySelector('g[data-item-id="b-2k9d"]').getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    await page.mouse.move(block.left - 6, block.top - 6);
    await page.mouse.down();
    await page.mouse.move(block.right - 20, block.bottom - 20, { steps: 5 });
    await page.mouse.move(block.right + 6, block.bottom + 6, { steps: 5 });
    await page.mouse.up();
    check('lasso à la souris : le bloc encadré est sélectionné',
      await page.evaluate(() => JSON.stringify(
        document.getElementById('editeur').getSelection()
          .map((item) => item.id)) === '["b-2k9d"]'));

    // tracé d'un message à la vraie souris, boîte à outils de l'hôte
    // (toolbox="none", comme dans Ossie)
    await page.click('details.options summary');
    await page.click('#toolbox-hote');
    // la barre change de hauteur : laisser le zoom ajusté se recalculer,
    // puis amener la zone du dessin (centré, où qu'il soit) dans la vue
    await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('editeur').shadowRoot
      .querySelector('.urban-sequence-scroll')
      .scrollIntoView({ block: 'nearest' }));
    const ends = await page.evaluate(() => {
      const root = document.getElementById('editeur').shadowRoot;
      const box = (id) => root.querySelector(`g[data-item-id="${ id }"]`)
        .getBoundingClientRect();
      const client = box('C');
      const api = box('A');
      const svg = root.querySelector('svg').getBoundingClientRect();
      return {
        x1: (client.left + client.right) / 2,
        y1: (client.top + client.bottom) / 2,
        x2: (api.left + api.right) / 2,
        // dans la partie visible du dessin, sous les messages : les
        // polices (donc la hauteur) varient d'une machine à l'autre
        y2: Math.min(svg.bottom - 5,
          root.querySelector('.urban-sequence-scroll')
            .getBoundingClientRect().bottom - 5,
          window.innerHeight - 5)
      };
    });
    const countBefore = await page.evaluate(() =>
      document.getElementById('editeur').getModel().items.length);
    await page.mouse.move(ends.x1, ends.y1);
    await page.mouse.down();
    // un pas de côté, sans sortir de la partie visible
    await page.mouse.move(ends.x1 + 30, Math.min(ends.y1 + 40, ends.y2),
      { steps: 4 });
    await page.mouse.move(ends.x2, ends.y2, { steps: 6 });
    await page.mouse.up();
    check('tracé à la souris avec toolbox="none" : message C->>A créé et sélectionné',
      await page.evaluate((count) => {
        const editor = document.getElementById('editeur');
        const items = editor.getModel().items;
        const created = items.find((item) =>
          item.id === editor.getSelection()[0]?.id);
        return items.length === count + 1 && created?.from === 'C'
          && created.to === 'A';
      }, countBefore));
    // remettre le diagramme et le zoom comme avant pour la suite
    await page.evaluate(() => {
      const editor = document.getElementById('editeur');
      editor.undo();
      editor.zoomTo(1);
    });
    await page.click('#toolbox-hote');

    // fenêtre intégrée : l'hôte sans grille n'appelle pas preventDefault
    await page.click('#fenetre-integree');
    await clickItem('m-91c2');
    await page.waitForFunction(() => Boolean(
      document.getElementById('editeur').shadowRoot
        .querySelector('.urban-sequence-props')));
    check('case cochée : la fenêtre intégrée du composant s’affiche', true);
    await page.click('#fenetre-integree');

    // update → urban-sequence-change → panneaux rafraîchis
    await page.click('#renommer');
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')
        ?.textContent ?? '').includes('(bis)'));
    check('update() réécrit la ligne touchée et émet le changement',
      (await textOf('source-mermaid'))
        .includes('C->>A: Créer la commande (bis)'));
    check('le dessin suit la modification',
      await page.evaluate(() =>
        (document.getElementById('editeur')
          ?.shadowRoot?.querySelector('svg')?.textContent ?? '')
          .includes('(bis)')));

    // thème : les variables CSS changent le dessin à chaud
    await page.click('[data-theme="ossie"]');
    await page.waitForTimeout(400);
    check('le thème Ossie recolore les numéros (variables CSS)',
      await page.evaluate(() => {
        const chip = document.getElementById('editeur')
          ?.shadowRoot?.querySelector('circle.us-number');
        return chip !== null
          && getComputedStyle(chip).fill === 'rgb(15, 92, 85)';
      }));

    // vue source : bascule dessin / texte
    await page.click('[data-view="source"]');
    await page.waitForFunction(() => {
      const area = document.getElementById('editeur')
        ?.shadowRoot?.querySelector('textarea');
      return Boolean(area) && area.value.includes('sequenceDiagram');
    });
    check('la vue source montre le texte Mermaid éditable', true);
    await page.click('[data-view="diagram"]');
    await page.waitForFunction(() => Boolean(
      document.getElementById('editeur')
        ?.shadowRoot?.querySelector('svg')));
    check('le retour au dessin redessine', true);

    // un autre exemple s'ouvre
    await page.click('[data-exemple="paiement"]');
    await page.waitForFunction(() =>
      (document.getElementById('editeur')
        ?.shadowRoot?.querySelector('svg')?.textContent ?? '')
        .includes('Autoriser le paiement'));
    check('l’exemple « Paiement & stock » s’ouvre',
      (await textOf('source-mermaid')).includes('%% @b-loop1'));

    check('les téléchargements sont proposés',
      await page.evaluate(() =>
        Boolean(document.getElementById('dl-mmd')
          && document.getElementById('dl-yaml'))));

    // un fichier local invalide affiche l'erreur sans casser la page
    await page.setInputFiles('#fichier-local', {
      name: 'invalide.mmd',
      mimeType: 'text/plain',
      buffer: Buffer.from('flowchart TD\n  A-->B\n')
    });
    await page.waitForFunction(() =>
      (document.getElementById('messages')?.textContent ?? '')
        .includes('NOT_SEQUENCE'));
    check('un fichier local invalide affiche l’erreur sans casser la page',
      true);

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
