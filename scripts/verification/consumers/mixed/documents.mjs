/** The saved documents the mixed consumer draws, repairs or refuses. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const corpus = JSON.parse(readFileSync(join(import.meta.dirname, '../../inputs.json'), 'utf8'));
const entry = (id) => corpus.find((row) => row.id === id);
const still = (id) => ({ ...entry(id).spec, animation: false });
const sequence = entry('behavior/chart-sequence');

/** One document per family. */
export const DOCUMENTS = {
  chart: { spec: still('change-over-time/line-series') },
  table: { spec: still('tables/basic') },
  map: { spec: still('maps/choropleth-basic') },
  sequence: { spec: sequence.spec, sequence: sequence.sequence },
};

/** A v8 chart: current validation refuses it and the migrations repair it. */
export const OLD_DOCUMENT = { spec: { ...entry('comparison/bar-basic').spec, animation: 'legacy' } };

/** Wrong in three places, so a reader that keeps only the first error is caught. */
export const BAD_DOCUMENT = {
  spec: { mark: 'bar', data: [{ town: 'Brookton', trips: 6 }], encoding: { x: { field: 'miles', type: 'number' }, y: { field: 'city', type: 'nominal' } } },
};
