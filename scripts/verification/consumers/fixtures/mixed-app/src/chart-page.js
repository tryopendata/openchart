/** A page that only ever draws the chart family, built alongside the other families' pages. */
import * as adapter from './chart.js';
import { start } from './reader.js';

start(() => adapter);
