/** A page that only ever draws the table family, built alongside the other families' pages. */
import * as adapter from './table.js';
import { start } from './reader.js';

start(() => adapter);
