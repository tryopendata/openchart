/** The same document on a server, with no DOM. */

import { isLayerSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { clinicWaits, marks } from './clinic-waits';
import { expandCustomMark } from './expand';

/** @throws Error listing each authored path when the document is invalid. */
export function renderClinicWaits(): string {
  const { spec, errors } = expandCustomMark(clinicWaits, marks);
  if (!spec) throw new Error(errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  if (!isLayerSpec(spec)) throw new TypeError('Expected the layers of a box plot.');
  return renderStaticSVG(spec, { width: 640, height: 400 });
}
