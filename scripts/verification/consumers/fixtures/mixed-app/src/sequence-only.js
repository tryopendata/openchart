/** The single-import control: one factory, no document checks and nothing shared with another family. */
import { mount } from './sequence.js';

const { spec, sequence } = JSON.parse(document.querySelector('#document').textContent);
const view = mount(document.querySelector('#stage'), spec, sequence);
await document.fonts.ready;
document.querySelector('#fallback').remove();
window.outcome = { state: 'drawn', errors: [], cause: null, view, steps: [] };
