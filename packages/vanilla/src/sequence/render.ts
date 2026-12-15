/** Assemble the optional SVG painter from independent tracks. */
import type { PreparedSequence, SequenceTarget } from '@opendata-ai/openchart-engine';
import { renderChartSVG } from '../svg-renderer';
import { prepareAnnotations } from './annotations';
import { prepareClip } from './clip';
import { createSequenceFrames } from './frames';
import { prepareIntro } from './intro';
import { prepareLines } from './lines';
import { createSegment } from './segment';
import type { InstallView } from './types';

export function movingLayout(target: SequenceTarget) {
  return { ...target.layout, marks: target.drawMarks };
}

/** Every transition starts with clean, full line paths, even after rewinding from a hold. */
export function sequenceFrames(plan: PreparedSequence, install: InstallView) {
  return createSequenceFrames(plan, {
    install,
    intro: prepareIntro,
    source(target) {
      return renderChartSVG(movingLayout(target), document.createElement('div'), {
        plotClip: target.plotClip,
        interactive: false,
      });
    },
    segment(scene, interval) {
      return createSegment(scene, interval, [prepareLines, prepareAnnotations, prepareClip]);
    },
  });
}
