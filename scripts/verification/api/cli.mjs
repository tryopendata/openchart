/**
 * Command line for the public API gate. Run after `bun run build`.
 *
 *   node scripts/verification/api/cli.mjs check [--root <dir>]
 *     Exits 1 and prints what to fix when an entry is broken, a change isn't approved, or
 *     an approval no longer matches a change.
 *   node scripts/verification/api/cli.mjs write [--root <dir>]
 *     Re-pins inventory.json to the current build. Only for a new control (a release);
 *     changes in between go through approved-changes.json.
 */
import { parseArgs } from 'node:util';
import { APPROVALS_PATH, checkPublicApi, INVENTORY_PATH } from './check.mjs';
import { buildInventory } from './inventory.mjs';
import { writeInventory } from './inventory-file.mjs';
import { formatReport, isClean } from './report.mjs';

const REPO_ROOT = new URL('../../..', import.meta.url).pathname;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { root: { type: 'string', default: REPO_ROOT } },
});
const [command = 'check'] = positionals;

if (command === 'check') {
  const result = checkPublicApi({ root: values.root });
  const report = formatReport(result, result.texts);
  if (isClean(result)) {
    console.log(report);
  } else {
    console.error(report);
    process.exitCode = 1;
  }
} else if (command === 'write') {
  const { inventory, problems } = buildInventory({ root: values.root });
  if (problems.length > 0) {
    console.error(formatReport({ problems, unapproved: [], stale: [] }, new Map()));
    console.error('Not writing an inventory of a broken build.');
    process.exitCode = 1;
  } else {
    writeInventory(INVENTORY_PATH, inventory);
    console.log(`Wrote ${INVENTORY_PATH}. Review its diff, then prune ${APPROVALS_PATH}.`);
  }
} else {
  console.error(`Unknown command "${command}". Use check or write.`);
  process.exitCode = 2;
}
