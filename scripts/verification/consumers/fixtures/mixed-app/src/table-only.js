/** The single-import control: one factory, no document checks and nothing shared with another family. */
import { mount } from './table.js';

const { spec } = JSON.parse(document.querySelector('#document').textContent);
const view = mount(document.querySelector('#stage'), spec);
await document.fonts.ready;
document.querySelector('#fallback').remove();
window.outcome = { state: 'drawn', errors: [], cause: null, view, steps: [] };
