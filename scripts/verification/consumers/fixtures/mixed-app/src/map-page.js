/** A page that only ever draws the map family, built alongside the other families' pages. */
import * as adapter from './map.js';
import { start } from './reader.js';

start(() => adapter);
