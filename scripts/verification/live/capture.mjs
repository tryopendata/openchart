/** Entry point for the live publication controls. */
import { study } from './study.mjs';

await study(...process.argv.slice(2));
