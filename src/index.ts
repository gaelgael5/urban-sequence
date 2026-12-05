import './style.css';

export * from './contract/types.ts';
export * from './contract/exportTypes.ts';
export * from './errors.ts';
// fonctions pures du contrat (import_export.fonctions_pures)
export { fromPlantUml } from './convert/fromPlantUml.ts';
export { toPlantUml } from './convert/toPlantUml.ts';
export { toSvg, type ToSvgOptions } from './convert/toSvg.ts';
export {
  exportDocument,
  type ExportDocumentOptions
} from './export/exportDiagram.ts';
export { UrbanSequenceElement } from './web-component/UrbanSequenceElement.tsx';

import { UrbanSequenceElement } from './web-component/UrbanSequenceElement.tsx';

if (!customElements.get('urban-sequence')) {
  customElements.define('urban-sequence', UrbanSequenceElement);
}
