/**
 * PNG d'un SVG autonome (standard d'export urban-*, §5 bis) : le SVG
 * est décodé comme image puis dessiné dans un canvas jamais attaché à
 * la page — aucune capture d'écran, rien ne dépend de l'affichage.
 * Mêmes octets d'un appel à l'autre (l'encodeur PNG du navigateur
 * n'écrit aucune date).
 */

import { ExportError } from '../errors.ts';
import { PNG_MAX_AREA, PNG_MAX_SIDE } from './capabilities.ts';

/** Rastérise `svg`, dont la taille (attributs width / height) vaut
 * déjà `width` × `height` px (avant arrondi). */
export async function rasterize(svg: string, width: number, height: number)
  : Promise<Uint8Array> {
  const pixelsW = Math.max(1, Math.round(width));
  const pixelsH = Math.max(1, Math.round(height));
  if (pixelsW > PNG_MAX_SIDE || pixelsH > PNG_MAX_SIDE
    || pixelsW * pixelsH > PNG_MAX_AREA) {
    throw new ExportError('EXPORT_FAILED',
      `PNG trop grand (${ pixelsW } × ${ pixelsH } px, au plus `
      + `${ PNG_MAX_SIDE } px de côté) : réduire l'option scale`);
  }
  const image = new Image();
  image.decoding = 'sync';
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = pixelsW;
  canvas.height = pixelsH;
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new ExportError('EXPORT_FAILED',
      'canvas 2D indisponible pour rastériser le PNG');
  }
  context.drawImage(image, 0, 0, pixelsW, pixelsH);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'));
  if (blob === null) {
    throw new ExportError('EXPORT_FAILED',
      `le navigateur n'a pas pu encoder le PNG (${ pixelsW } × ${ pixelsH } px)`);
  }
  return new Uint8Array(await blob.arrayBuffer());
}

const GENERIC = new Set([ 'serif', 'sans-serif', 'monospace', 'cursive',
  'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace',
  '-apple-system' ]);

/**
 * La première police de la pile, si c'est une police chargée par la
 * page (`@font-face`, FontFace) : une image SVG ne voit pas les
 * polices de la page, le PNG est donc rendu avec la police de repli
 * (avertissement EXPORT_FONT_FALLBACK). null sinon.
 */
export function fontFallback(fontFamily: string): string | null {
  const first = fontFamily.split(',')[0]?.trim()
    .replace(/^["']|["']$/g, '') ?? '';
  if (first === '' || GENERIC.has(first.toLowerCase())
    || typeof document === 'undefined' || document.fonts === undefined) {
    return null;
  }
  for (const face of document.fonts) {
    if (face.family.replace(/^["']|["']$/g, '').toLowerCase()
      === first.toLowerCase()) {
      return first;
    }
  }
  return null;
}
