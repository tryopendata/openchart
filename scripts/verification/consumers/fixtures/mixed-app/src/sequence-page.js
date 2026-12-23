/** A page that only ever draws the sequence family, built alongside the other families' pages. */
import * as adapter from './sequence.js';
import { start } from './reader.js';

start(() => adapter);
