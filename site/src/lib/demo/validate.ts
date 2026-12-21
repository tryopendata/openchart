/**
 * Validates a demo spec with the library's own `validateSpec`, so a bad spec
 * fails the build with every problem listed instead of rendering a broken chart.
 */
import { isRaceSpec } from "@opendata-ai/openchart-core";
import { prepareRace, type ValidationError, validateSpec } from "@opendata-ai/openchart-engine";

/** Thrown when a demo's spec fails validation. The message lists every problem and the demo id. */
export class InvalidDemoError extends Error {
  /** The validator's findings, for callers that want them structured. */
  readonly problems: readonly ValidationError[];

  constructor(id: string, problems: readonly ValidationError[], options?: ErrorOptions) {
    super(
      `Demo "${id}" has an invalid spec:\n${problems.map(describeProblem).join("\n")}`,
      options,
    );
    this.name = "InvalidDemoError";
    this.problems = problems;
  }
}

function describeProblem({ path, message, suggestion }: ValidationError): string {
  const where = path === "" ? "(spec root)" : path;
  return `- ${where}: ${message}${suggestion ? ` ${suggestion}` : ""}`;
}

/** Everything wrong with a spec, plus the race preparation error behind a race data problem. */
export type SpecFindings = {
  problems: ValidationError[];
  /** The error `prepareRace` threw, when the only problem is the race data. */
  raceFailure?: unknown;
};

/**
 * Judges a spec like the library: `validateSpec`, then for a valid race the
 * data rules `prepareRace` enforces, which a state spec otherwise meets only when it mounts.
 */
export function findSpecProblems(spec: unknown): SpecFindings {
  const validation = validateSpec(spec);
  if (!validation.valid) return { problems: validation.errors };
  if (!isRaceSpec(validation.spec)) return { problems: [] };
  try {
    prepareRace(validation.spec, {});
    return { problems: [] };
  } catch (raceFailure) {
    const message = raceFailure instanceof Error ? raceFailure.message : String(raceFailure);
    return {
      problems: [{ path: "", code: "INVALID_VALUE", message, suggestion: "" }],
      raceFailure,
    };
  }
}

/** Every validation problem in a spec, with a race data failure as one INVALID_VALUE at the root. */
export function collectSpecProblems(spec: unknown): ValidationError[] {
  return findSpecProblems(spec).problems;
}

/**
 * Checks a demo spec.
 *
 * @throws {InvalidDemoError} When the spec is not a valid VizSpec, or a race's data
 *   breaks a rule `prepareRace` enforces (that error is the `cause`).
 */
export function validateDemo(id: string, spec: unknown): void {
  const { problems, raceFailure } = findSpecProblems(spec);
  if (problems.length === 0) return;
  throw new InvalidDemoError(
    id,
    problems,
    raceFailure === undefined ? undefined : { cause: raceFailure },
  );
}
