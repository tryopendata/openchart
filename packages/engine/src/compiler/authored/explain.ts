/**
 * Chooses what to report when no union alternative matches and none could be selected. A shared
 * discriminator gets one merged error listing every accepted literal; otherwise the closest
 * alternative's errors are reported.
 */
import { type Issue, literalIssue, typeIssue } from './issues';

function issueKey(issue: Issue): string {
  return `${issue.path}\0${issue.code}\0${issue.message}`;
}

/** The alternative with the fewest errors; the first one wins a tie, so output is stable. */
export function closest(trials: readonly Issue[][]): Issue[] {
  let best = trials[0];
  for (const trial of trials) if (trial.length < best.length) best = trial;
  return best;
}

function rootTypeMiss(trial: readonly Issue[], path: string): Issue | undefined {
  return trial.find((issue) => issue.code === 'INVALID_TYPE' && issue.path === path);
}

// When every remaining alternative first fails on a literal at the same path, that path is the
// discriminator (`mark`, `type`), and its accepted literals are the useful answer. Errors every
// alternative shares are reported with it; the rest depend on which alternative was meant.
function mergeDiscriminator(
  trials: readonly Issue[][],
  path: string,
  types: number,
): Issue[] | undefined {
  const firsts = trials.map((trial) => trial.find((issue) => issue.expected));
  const first = firsts[0];
  if (!first || firsts.some((issue) => issue?.path !== first.path)) return undefined;
  const expected = [...new Set(firsts.flatMap((issue) => issue?.expected ?? []))];
  // Types of alternatives that failed at the union's own path only describe that path.
  const rootTypes = first.path === path ? types : 0;
  const mask = firsts.reduce((bits, issue) => bits | (issue?.types ?? 0), rootTypes);
  const others = trials.slice(1).map((trial) => new Set(trial.map(issueKey)));
  const shared = trials[0].filter(
    (issue) => issue.path !== first.path && others.every((keys) => keys.has(issueKey(issue))),
  );
  return [literalIssue(first.path, expected, first.actual, mask), ...shared];
}

/**
 * Explains a union where no alternative matched. Alternatives that reject the value's type at the
 * union's own path only contribute their type to the message.
 */
export function explainNoMatch(trials: readonly Issue[][], path: string, value: unknown): Issue[] {
  let types = 0;
  const shaped: Issue[][] = [];
  for (const trial of trials) {
    const miss = rootTypeMiss(trial, path);
    if (miss) types |= miss.types ?? 0;
    else shaped.push(trial);
  }
  if (shaped.length === 0) return [typeIssue(path, types, value)];
  return mergeDiscriminator(shaped, path, types) ?? closest(shaped);
}
