/** One page for every family: the adapter loads once the document's family is known. */
import { start } from './reader.js';

const adapters = {
  chart: () => import('./chart.js'),
  table: () => import('./table.js'),
  map: () => import('./map.js'),
  ...(__PLAYER__ ? { sequence: () => import('./sequence.js') } : {}),
};

start((family) => adapters[family]());
