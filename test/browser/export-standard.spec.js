/**
 * Exports selon le standard urban-* (contrat : import_export.standard)
 * : getExportCapabilities(), exportDiagram(request) et la fonction
 * pure exportDocument — formats svg, png, mermaid (11, 10), plantuml ;
 * export hors affichage (élément jamais attaché, masqué, hors écran),
 * codes d'erreur, aucun effet de bord.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { exportDocument } from '../../src/index.ts';
import pkg from '../../package.json';

import exemple from '../fixtures/roundtrip/01-exemple-contrat.mmd?raw';
import types11 from '../fixtures/roundtrip/19-mermaid11-types-codes.mmd?raw';

const TOUR = 'sequenceDiagram\n  title Tour des constructions\n'
  + '  participant A as Amont\n  participant B as Aval\n'
  + '  %% @m-1\n  A->B: sans pointe\n'
  + '  %% @m-2\n  A->>+B: avec activation\n'
  + '  %% @n-1\n  Note over A: une note\n'
  + '  %% @r-1\n  rect rgb(230, 240, 250)\n'
  + '    %% @m-3\n    B-->>-A: retour\n  end\n'
  + '  frobnicate A\n';

const created = [];
afterEach(() => {
  while (created.length > 0) {
    created.pop().remove();
  }
});

/** Élément chargé ; `attach` : null (jamais attaché) ou style. */
function make(mermaid, attach = 'width:800px;height:500px') {
  const element = document.createElement('urban-sequence');
  created.push(element);
  if (attach !== null) {
    element.setAttribute('style', attach);
    document.body.appendChild(element);
  }
  if (mermaid !== undefined) {
    element.setSource({ mermaid });
  }
  return element;
}

async function rejection(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('promesse tenue alors qu’un rejet était attendu');
}

/** Largeur, hauteur et type de couleur d'un PNG (en-tête IHDR). */
function pngHeader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20),
    colorType: bytes[25] };
}
const PNG_SIGNATURE = [ 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a ];

/** Pixel [r, g, b, a] d'un PNG. */
async function pixel(bytes, x, y) {
  const bitmap = await createImageBitmap(
    new Blob([ bytes ], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return [ ...context.getImageData(x, y, 1, 1).data ];
}

/** Taille déclarée (unités) d'un SVG exporté. */
function svgSize(text) {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml')
    .documentElement;
  const [ , , width, height ] = root.getAttribute('viewBox').split(' ')
    .map(Number);
  return { width, height, root };
}

describe('getExportCapabilities', () => {
  it('standard 1, composant et version du paquet, quatre formats', async () => {
    const caps = await make().getExportCapabilities();
    expect(caps.standard).toBe('1');
    expect(caps.component).toEqual({ name: 'urban-sequence',
      version: pkg.version });
    expect(caps.formats.map((format) => format.id))
      .toEqual([ 'svg', 'png', 'mermaid', 'plantuml' ]);
    const byId = Object.fromEntries(caps.formats.map((f) => [ f.id, f ]));
    expect(byId.svg.versions[0].id).toBe('1.1');
    expect(byId.png.output).toBe('binary');
    expect(byId.png.versions[0].id).toBe('1.2');
    expect(byId.mermaid.versions.map((v) => v.id)).toEqual([ '11', '10' ]);
    expect(byId.mermaid.genres[0].id).toBe('sequenceDiagram');
    expect(byId.plantuml.genres[0].id).toBe('sequence');
    for (const format of caps.formats) {
      expect(format.scope).toBe('document');
    }
    const scale = byId.png.options.find((option) => option.id === 'scale');
    expect(scale).toMatchObject({ type: 'number', default: 2 });
    expect(scale.min).toBeLessThanOrEqual(1);
    expect(scale.max).toBeGreaterThanOrEqual(4);
    expect(byId.png.options.find((o) => o.id === 'background').default)
      .toBe('#ffffff');
  });

  it('avant tout chargement, sur un élément jamais attaché ; copie neuve', async () => {
    const detached = make(undefined, null);
    const caps = await detached.getExportCapabilities();
    expect(caps.formats.length).toBe(4);
    caps.formats.length = 0;
    expect((await detached.getExportCapabilities()).formats.length).toBe(4);
  });
});

describe('exportDiagram : SVG', () => {
  it('le même SVG que exportSvg() à options égales', async () => {
    const element = make(exemple);
    const result = await element.exportDiagram({ format: 'svg',
      options: { theme: 'current', background: 'transparent', margin: 16 } });
    expect(result.content).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' + await element.exportSvg());
    expect(result).toMatchObject({ format: 'svg', genre: 'diagram',
      version: '1.1', mediaType: 'image/svg+xml' });
  });

  it('autonome : en-tête XML, version, fond blanc, marge, sans var()', async () => {
    const element = make(exemple);
    element.style.setProperty('--urban-sequence-text', 'rgb(1, 2, 3)');
    const plain = await element.exportSvg();
    const { content } = await element.exportDiagram({ format: 'svg' });
    expect(content.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'))
      .toBe(true);
    const { width, height, root } = svgSize(content);
    expect(root.getAttribute('version')).toBe('1.1');
    expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
    // marge 20 au lieu de 16 : 4 de plus de chaque côté
    const base = svgSize(plain);
    expect(width).toBe(base.width + 8);
    expect(height).toBe(base.height + 8);
    expect(content).toContain('fill="#ffffff"');
    expect(content).not.toContain('var(');
    // thème clair par défaut ; « current » suit l'hôte
    expect(content).not.toContain('rgb(1, 2, 3)');
    const current = await element.exportDiagram({ format: 'svg',
      options: { theme: 'current' } });
    expect(current.content).toContain('rgb(1, 2, 3)');
  });

  it('comptes : participants, messages, note, bloc, activation, ligne', async () => {
    const result = await make(TOUR).exportDiagram({ format: 'svg' });
    expect(result.counts).toEqual({
      exported: { participant: 2, message: 3, note: 1, block: 1,
        activation: 1, line: 1 },
      skipped: {}
    });
    expect(result.warnings).toEqual([]);
    expect(result.filename).toBe('tour-des-constructions.svg');
  });
});

describe('exportDiagram : PNG', () => {
  it('PNG valide, dimensions = dessin × scale, fond blanc par défaut', async () => {
    const element = make(exemple);
    const svg = await element.exportDiagram({ format: 'svg' });
    const { width, height } = svgSize(svg.content);
    const result = await element.exportDiagram({ format: 'png' });
    expect(result.content).toBeInstanceOf(Uint8Array);
    expect([ ...result.content.slice(0, 8) ]).toEqual(PNG_SIGNATURE);
    expect(result).toMatchObject({ format: 'png', version: '1.2',
      mediaType: 'image/png', filename: 'sequence.png' });
    const header = pngHeader(result.content);
    expect(header.width).toBe(Math.round(width * 2));
    expect(header.height).toBe(Math.round(height * 2));
    expect(await pixel(result.content, 1, 1)).toEqual([ 255, 255, 255, 255 ]);

    const three = await element.exportDiagram({ format: 'png',
      options: { scale: 3 } });
    expect(pngHeader(three.content).width).toBe(Math.round(width * 3));
  });

  it('transparent : canal alpha ; même dessin que le SVG', async () => {
    const element = make(exemple);
    const result = await element.exportDiagram({ format: 'png',
      options: { background: 'transparent', scale: 1 } });
    expect(pngHeader(result.content).colorType).toBe(6); // RGBA
    expect((await pixel(result.content, 1, 1))[3]).toBe(0);
    // fond coloré : le coin prend la couleur demandée
    const blue = await element.exportDiagram({ format: 'png',
      options: { background: '#0000ff', scale: 1 } });
    expect(await pixel(blue.content, 1, 1)).toEqual([ 0, 0, 255, 255 ]);
  });

  it('deux appels identiques : mêmes octets', async () => {
    const element = make(exemple);
    const first = await element.exportDiagram({ format: 'png' });
    const second = await element.exportDiagram({ format: 'png' });
    expect(second.content).toEqual(first.content);
  });

  it('police chargée par la page : EXPORT_FONT_FALLBACK (PNG seulement)', async () => {
    const face = new FontFace('Police De La Page', 'local(Arial)');
    document.fonts.add(face);
    try {
      const element = make(exemple);
      element.style.setProperty('--urban-sequence-font-family',
        '"Police De La Page", sans-serif');
      const png = await element.exportDiagram({ format: 'png' });
      expect(png.warnings).toEqual([ expect.objectContaining({
        code: 'EXPORT_FONT_FALLBACK' }) ]);
      const svg = await element.exportDiagram({ format: 'svg' });
      expect(svg.warnings).toEqual([]);
      expect(svg.content).toContain('Police De La Page');
    } finally {
      document.fonts.delete(face);
    }
  });

  it('scale hors bornes : EXPORT_OPTION_INVALID', async () => {
    const element = make(exemple);
    for (const scale of [ 0.5, 5, Number.NaN, '2' ]) {
      const error = await rejection(element.exportDiagram({ format: 'png',
        options: { scale } }));
      expect(error.name).toBe('ExportError');
      expect(error.code).toBe('EXPORT_OPTION_INVALID');
      expect(error.detail.requested).toBe('scale');
    }
  });
});

describe('exportDiagram : Mermaid', () => {
  it('11 par défaut, sans identifiants ; withIds les garde', async () => {
    const element = make(exemple);
    const result = await element.exportDiagram({ format: 'mermaid' });
    expect(result).toMatchObject({ format: 'mermaid',
      genre: 'sequenceDiagram', version: '11', mediaType: 'text/plain',
      filename: 'sequence.mmd' });
    expect(result.content).not.toContain('%% @');
    expect(result.content).toBe(element.exportMermaid({ withIds: false }));
    const withIds = await element.exportDiagram({ format: 'mermaid',
      options: { withIds: true } });
    expect(withIds.content).toBe(element.exportMermaid());
  });

  it('10 : configuration @{ … } retirée, comptée et signalée', async () => {
    const element = make(types11);
    const eleven = await element.exportDiagram({ format: 'mermaid' });
    expect(eleven.content).toContain('@{');
    const ten = await element.exportDiagram({ format: 'mermaid',
      version: '10' });
    expect(ten.version).toBe('10');
    expect(ten.content).not.toContain('@{');
    expect(ten.content).toMatch(/participant B as Base de données/);
    expect(ten.content).toMatch(/participant Q\n/);
    expect(ten.counts.skipped.participantConfig).toBe(2);
    expect(ten.warnings.map((w) => [ w.code, w.itemId ])).toEqual([
      [ 'EXPORT_PARTICIPANT_CONFIG_REMOVED', 'B' ],
      [ 'EXPORT_PARTICIPANT_CONFIG_REMOVED', 'Q' ]
    ]);
    // le document n'a pas bougé
    expect(element.getSource().mermaid).toBe(types11);
  });

  it('icônes : withTypes en 11 les traduit, sinon comptées sautées', async () => {
    const element = make('sequenceDiagram\n  participant D as Base\n'
      + '  participant U as Usager\n  %% @m-1\n  U->>D: lit\n');
    element.icons = { database: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
      user: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>' };
    element.setSource({ mermaid: element.getSource().mermaid,
      extend: { version: 1, items: { D: { icon: 'database' },
        U: { icon: 'user' } } } });
    const typed = await element.exportDiagram({ format: 'mermaid',
      options: { withTypes: true } });
    expect(typed.content).toContain('participant D@{ "type" : "database" } as Base');
    expect(typed.counts.exported.icon).toBe(1);
    expect(typed.counts.skipped.icon).toBe(1);
    expect(typed.warnings).toEqual([ expect.objectContaining({
      code: 'EXPORT_ICON_SKIPPED', itemId: 'U' }) ]);
    const svg = await element.exportDiagram({ format: 'svg' });
    expect(svg.counts.exported.icon).toBe(2);
    expect(svg.counts.skipped).toEqual({});
  });
});

describe('exportDiagram : PlantUML', () => {
  it('pertes comptées et signalées ; sans identifiants par défaut', async () => {
    const element = make(TOUR);
    const result = await element.exportDiagram({ format: 'plantuml' });
    expect(result).toMatchObject({ format: 'plantuml', genre: 'sequence',
      version: '1.2023+', filename: 'tour-des-constructions.puml' });
    expect(result.content).toMatch(/^@startuml\n/);
    expect(result.content).not.toContain('\' @');
    expect(result.counts.skipped).toEqual({ line: 1 });
    expect(result.counts.exported).toEqual({ participant: 2, message: 3,
      note: 1, block: 1, activation: 1 });
    expect(result.warnings.map((w) => [ w.code, w.itemId ])).toEqual([
      [ 'EXPORT_ARROW_APPROXIMATED', 'm-1' ],
      [ 'EXPORT_BLOCK_APPROXIMATED', 'r-1' ],
      [ 'EXPORT_LINE_SKIPPED', undefined ]
    ]);
    const withIds = await element.exportDiagram({ format: 'plantuml',
      options: { withIds: true } });
    expect(withIds.content).toBe(element.exportPlantUml());
  });
});

describe('hors affichage', () => {
  it('jamais attaché, display:none, visibility:hidden, hors écran : même contenu', async () => {
    const shown = make(TOUR);
    const reference = {
      svg: (await shown.exportDiagram({ format: 'svg' })).content,
      png: (await shown.exportDiagram({ format: 'png' })).content
    };
    const variants = [
      make(TOUR, null),
      make(TOUR, 'display:none'),
      make(TOUR, 'visibility:hidden;width:800px;height:500px'),
      make(TOUR, 'position:absolute;left:-10000px;top:0;width:800px;height:500px'),
      make(TOUR, 'display:block;width:0;height:0;overflow:hidden')
    ];
    for (const element of variants) {
      expect((await element.exportDiagram({ format: 'svg' })).content)
        .toBe(reference.svg);
      expect((await element.exportDiagram({ format: 'png' })).content)
        .toEqual(reference.png);
    }
  });

  it('élément jamais attaché : thème « current » lu dans ses styles en ligne', async () => {
    const element = make(exemple, null);
    element.style.setProperty('--urban-sequence-text', 'rgb(1, 2, 3)');
    const result = await element.exportDiagram({ format: 'svg',
      options: { theme: 'current' } });
    expect(result.content).toContain('rgb(1, 2, 3)');
  });
});

describe('documents vides, absents, illisibles', () => {
  it('diagramme vide : fichiers valides, compteurs à zéro, EXPORT_EMPTY', async () => {
    const element = make('sequenceDiagram\n');
    for (const format of [ 'svg', 'png', 'mermaid', 'plantuml' ]) {
      const result = await element.exportDiagram({ format });
      expect(result.counts, format).toEqual({ exported: {}, skipped: {} });
      expect(result.warnings.map((w) => w.code), format)
        .toEqual([ 'EXPORT_EMPTY' ]);
    }
    const svg = await element.exportDiagram({ format: 'svg' });
    expect(svg.content).toContain('Diagramme vide');
    expect(new DOMParser().parseFromString(svg.content, 'image/svg+xml')
      .querySelector('parsererror')).toBeNull();
    const png = await element.exportDiagram({ format: 'png' });
    expect([ ...png.content.slice(0, 8) ]).toEqual(PNG_SIGNATURE);
    const mermaid = await element.exportDiagram({ format: 'mermaid' });
    expect(mermaid.content.trim()).toBe('sequenceDiagram');
  });

  it('aucun document chargé : EXPORT_NO_DOCUMENT', async () => {
    for (const element of [ make(), make(undefined, null) ]) {
      for (const format of [ 'svg', 'png', 'mermaid', 'plantuml' ]) {
        const error = await rejection(element.exportDiagram({ format }));
        expect(error.name).toBe('ExportError');
        expect(error.code).toBe('EXPORT_NO_DOCUMENT');
      }
    }
  });

  it('texte illisible chargé : EXPORT_FAILED, cause NOT_SEQUENCE', async () => {
    const element = make();
    element.setSource({ mermaid: 'flowchart TD\n  A-->B\n' });
    for (const format of [ 'svg', 'mermaid' ]) {
      const error = await rejection(element.exportDiagram({ format }));
      expect(error.code).toBe('EXPORT_FAILED');
      expect(error.cause.code).toBe('NOT_SEQUENCE');
    }
  });
});

describe('requêtes refusées, jamais remplacées par le défaut', () => {
  const cases = [
    [ { format: 'pdf' }, 'EXPORT_FORMAT_UNKNOWN', 'pdf',
      [ 'svg', 'png', 'mermaid', 'plantuml' ] ],
    [ { format: 'mermaid', version: '9' }, 'EXPORT_VERSION_UNKNOWN', '9',
      [ '11', '10' ] ],
    [ { format: 'mermaid', genre: 'flowchart' }, 'EXPORT_GENRE_UNKNOWN',
      'flowchart', [ 'sequenceDiagram' ] ],
    [ { format: 'svg', options: { zoom: 2 } }, 'EXPORT_OPTION_INVALID',
      'zoom', [ 'margin', 'background', 'theme' ] ],
    [ { format: 'svg', options: { theme: 'dark' } }, 'EXPORT_OPTION_INVALID',
      'theme', [ 'light', 'current' ] ],
    [ { format: 'svg', options: { margin: -1 } }, 'EXPORT_OPTION_INVALID',
      'margin' ],
    [ { format: 'svg', options: { background: 'pas une couleur' } },
      'EXPORT_OPTION_INVALID', 'background' ],
    [ { format: 'mermaid', options: { withIds: 'oui' } },
      'EXPORT_OPTION_INVALID', 'withIds' ],
    [ { format: 'plantuml', options: { withTypes: true } },
      'EXPORT_OPTION_INVALID', 'withTypes' ]
  ];
  for (const [ request, code, requested, accepted ] of cases) {
    it(`${ JSON.stringify(request) } → ${ code }`, async () => {
      const error = await rejection(make(exemple).exportDiagram(request));
      expect(error.name).toBe('ExportError');
      expect(error.code).toBe(code);
      expect(error.detail.requested).toBe(requested);
      if (accepted !== undefined) {
        expect(error.detail.accepted).toEqual(accepted);
      }
    });
  }
});

describe('aucun effet de bord', () => {
  it('sélection, vue, zoom, source inchangés ; aucun événement', async () => {
    const element = make(exemple);
    element.select([ 'm-7f3a' ]);
    element.zoomTo(1.5);
    const events = [];
    for (const name of [ 'urban-sequence-change', 'urban-sequence-select',
      'urban-sequence-zoom', 'urban-sequence-history',
      'urban-sequence-error' ]) {
      element.addEventListener(name, () => events.push(name));
    }
    const before = element.getSource();
    for (const format of [ 'svg', 'png', 'mermaid', 'plantuml' ]) {
      await element.exportDiagram({ format });
    }
    await element.exportDiagram({ format: 'mermaid', version: '10' });
    await rejection(element.exportDiagram({ format: 'pdf' }));
    expect(element.getSelection().map((item) => item.id)).toEqual([ 'm-7f3a' ]);
    expect(element.view).toBe('diagram');
    expect(element.zoom).toBe(1.5);
    expect(element.getSource()).toEqual(before);
    expect(events).toEqual([]);
  });
});

describe('exportDocument (fonction pure)', () => {
  it('même résultat que l’élément, sans élément', async () => {
    const element = make(TOUR);
    for (const request of [ { format: 'svg' }, { format: 'mermaid' },
      { format: 'plantuml' }, { format: 'png', options: { scale: 1 } } ]) {
      const pure = await exportDocument({ mermaid: TOUR }, request);
      const fromElement = await element.exportDiagram(request);
      expect(pure).toEqual(fromElement);
    }
  });

  it('Mermaid illisible : EXPORT_FAILED', async () => {
    const error = await rejection(exportDocument({ mermaid: 'flowchart\n' },
      { format: 'svg' }));
    expect(error.code).toBe('EXPORT_FAILED');
    expect(error.cause.code).toBe('NOT_SEQUENCE');
  });

  it('nom de fichier : slug du titre, accents retirés', async () => {
    const result = await exportDocument({
      mermaid: 'sequenceDiagram\n  title Paiement & stock — été\n  A->>B: x\n'
    }, { format: 'plantuml' });
    expect(result.filename).toBe('paiement-stock-ete.puml');
  });
});
