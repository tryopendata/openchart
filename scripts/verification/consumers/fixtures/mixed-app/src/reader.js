/** Reads the page's saved document, checks it and draws it with the adapter for its family. */
import { migrateSpecV8, migrateSpecV9, validateSpec } from '@opendata-ai/openchart-engine';

/** What the page did with its document, for the check that drives it. */
const outcome = { state: 'loading', errors: [], cause: null, view: null, steps: [] };
window.outcome = outcome;

/** Accepts current specs as they are and, in builds with migrations, repairs older ones. */
function readSpec(input) {
  const current = validateSpec(input);
  if (current.valid || !__MIGRATIONS__) return { spec: input, errors: current.errors };
  const migrated = migrateSpecV9(migrateSpecV8(input).spec);
  return migrated.valid ? { spec: migrated.spec, errors: [] } : { spec: input, errors: current.errors };
}

function familyOf(spec, sequence) {
  if (spec.type === 'table' || spec.type === 'map') return spec.type;
  return __PLAYER__ && sequence ? 'sequence' : 'chart';
}

/**
 * Draws the document. A refused document or a module that fails to load leaves the fallback on
 * the page and records why in `window.outcome`.
 *
 * @param loadAdapter - Resolves a family name to its adapter module.
 */
export async function start(loadAdapter) {
  try {
    const saved = JSON.parse(document.querySelector('#document').textContent);
    const { spec, errors } = readSpec(saved.spec);
    if (errors.length > 0) {
      Object.assign(outcome, { state: 'refused', errors });
      return;
    }
    const family = familyOf(spec, saved.sequence);
    const { mount } = await loadAdapter(family);
    outcome.view = mount(document.querySelector('#stage'), spec, saved.sequence);
    if (__PLAYER__ && family === 'sequence') {
      const { describeSteps } = await import('./describe.js');
      outcome.steps = describeSteps(spec, saved.sequence);
    }
    await document.fonts.ready;
    document.querySelector('#fallback').remove();
    outcome.state = 'drawn';
  } catch (cause) {
    console.error('Consumer page:', cause);
    Object.assign(outcome, { state: 'failed', cause: String(cause) });
  }
}
