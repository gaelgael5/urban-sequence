import './style.css';

export * from './contract/types.ts';
export * from './errors.ts';
export { UrbanSequenceElement } from './web-component/UrbanSequenceElement.tsx';

import { UrbanSequenceElement } from './web-component/UrbanSequenceElement.tsx';

if (!customElements.get('urban-sequence')) {
  customElements.define('urban-sequence', UrbanSequenceElement);
}
