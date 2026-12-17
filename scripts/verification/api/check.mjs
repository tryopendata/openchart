/**
 * Runs the public API gate: builds the inventory of the installed packages, diffs it with
 * the committed inventory and sorts the differences by the approved change list.
 */
import { join } from 'node:path';
import { checkApprovals, diffInventories, readApprovals } from './compare.mjs';
import { PACKAGE_NAMES } from './entries.mjs';
import { buildInventory } from './inventory.mjs';
import { readInventory } from './inventory-file.mjs';

/** The committed inventory of the control build. */
export const INVENTORY_PATH = join(import.meta.dirname, 'inventory.json');

/** The reviewed list of changes allowed against the inventory. */
export const APPROVALS_PATH = join(import.meta.dirname, 'approved-changes.json');

/**
 * Checks the packages under `root` against an inventory and approvals.
 *
 * @param root - Directory whose node_modules holds the packages, as a consumer sees them.
 * @param packages - Short names to check; all six by default.
 * @returns Problems, every change, the unapproved ones, stale approvals, and the declaration
 *   text behind each digest for the report.
 * @throws {Error} When the inventory or approvals can't be read, or a package can't be inventoried.
 */
export function checkPublicApi({
  root,
  packages = PACKAGE_NAMES,
  inventoryPath = INVENTORY_PATH,
  approvalsPath = APPROVALS_PATH,
}) {
  const baseline = readInventory(inventoryPath);
  const approvals = readApprovals(approvalsPath);
  const { inventory, texts, problems } = buildInventory({ root, packages });
  const changes = diffInventories(baseline, inventory);
  return { problems, changes, ...checkApprovals(changes, approvals, packages), texts };
}
