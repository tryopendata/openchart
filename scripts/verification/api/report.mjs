/**
 * Turns a public API check into the message a developer reads when it fails: what broke,
 * each unapproved change with the current declaration behind it, stale approvals, and how
 * to accept a change on purpose.
 */
import { REGENERATE_COMMAND } from './inventory-file.mjs';

const APPROVALS_PATH = 'scripts/verification/api/approved-changes.json';

/** Lines of declaration text shown per changed declaration before it's cut short. */
const DECLARATION_PREVIEW_LINES = 30;

/** True when the check found nothing to fix. */
export function isClean({ problems, unapproved, stale }) {
  return problems.length === 0 && unapproved.length === 0 && stale.length === 0;
}

/**
 * Formats a check result for the console.
 *
 * @param texts - Declaration text per digest key, from the current build.
 */
export function formatReport({ problems, unapproved, stale }, texts) {
  if (isClean({ problems, unapproved, stale })) {
    return 'Public API matches the inventory and approved changes.';
  }
  const sections = [];
  if (problems.length > 0) {
    sections.push(
      `${problems.length} broken entr${problems.length === 1 ? 'y' : 'ies'} (fix the build or the exports map; these can't be approved):`,
      ...problems.map((problem) => `  ${problem}`),
    );
  }
  if (unapproved.length > 0) {
    sections.push(
      `${unapproved.length} unapproved public API change${unapproved.length === 1 ? '' : 's'}:`,
      ...unapproved.flatMap((change) => [`  ${change}`, ...declarationPreview(change, texts)]),
      `To accept a change on purpose, add it to ${APPROVALS_PATH} as`,
      '  { "change": "<the line above>", "reason": "<why, and the replacement for a removal>" }',
    );
  }
  if (stale.length > 0) {
    sections.push(
      `${stale.length} approved change${stale.length === 1 ? '' : 's'} no longer happen${stale.length === 1 ? 's' : ''}; remove from ${APPROVALS_PATH}:`,
      ...stale.map((change) => `  ${change}`),
      `After a release re-pins the control with ${REGENERATE_COMMAND}, clear the approvals it absorbed.`,
    );
  }
  return sections.join('\n');
}

function declarationPreview(change, texts) {
  const key = /^~ declaration (\S+) /.exec(change)?.[1];
  if (!key || !texts.has(key)) return [];
  const lines = texts.get(key).split('\n');
  const shown = lines.slice(0, DECLARATION_PREVIEW_LINES).map((line) => `      ${line}`);
  if (lines.length > DECLARATION_PREVIEW_LINES) {
    shown.push(`      ... ${lines.length - DECLARATION_PREVIEW_LINES} more lines`);
  }
  return ['    now declared as:', ...shown];
}
