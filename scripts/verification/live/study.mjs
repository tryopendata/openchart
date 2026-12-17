/** Writes the review manifest before returning a failure to the invoking shell. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { controls } from './controls.mjs';
import { benchmark } from './publisher.mjs';
import { replay } from './replay.mjs';
import { still } from './still.mjs';

/**
 * Runs the control matrix and publisher benchmark in a new output directory.
 * @throws {Error} If the directory, build or browser is unavailable, or a control fails.
 */
export async function study(directory, ...extra) {
  if (!directory?.trim() || extra.length) {
    throw new TypeError('Usage: node scripts/verification/live/capture.mjs NEW_OUTPUT_DIRECTORY');
  }
  const { inputsSha256, captures, publisher } = controls();
  mkdirSync(directory);
  await replay(async (context, environment) => {
    const report = { ...environment, inputsSha256, results: [] };
    try {
      for (const fixture of captures) {
        const capture = await still(context, directory, fixture);
        report.results.push(capture);
        if (capture.errors.length) throw new Error(`${fixture.file}: ${capture.errors.join('\n')}`);
      }
      report.publisher = await benchmark(context, publisher);
      if (report.publisher.errors.length) throw new Error(report.publisher.errors.join('\n'));
    } finally {
      writeFileSync(join(directory, 'manifest.json'), JSON.stringify(report, null, 2));
    }
    console.log(
      directory,
      report.results.length,
      'controls, publisher refresh (ms)',
      report.publisher.refreshMs,
    );
  });
}
