/**
 * Checks the editor text the way the library judges a spec: JSON syntax with
 * offsets, then validateSpec on the authored spec, then race data rules. Pure.
 *
 * The engine checks the authored spec before sugar can drop or rewrite a key,
 * so this validates the text as written and expands sugar only for its
 * warnings: the verdict here is the one the compiler would give. Every
 * problem carries a range in the original text.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { expandSpecSugar, validateSpec } from "@opendata-ai/openchart-engine";
import { type ParseError, parse, printParseErrorCode } from "jsonc-parser";
import { findSpecProblems } from "../../lib/demo/validate";
import { locatePointer } from "./json-locate";
import type { CheckResult, Problem, SourceRange } from "./types";

const BYTE_ORDER_MARK = "﻿";

/** Strict JSON: the spec must also load with `JSON.parse` wherever it is shared. */
const STRICT_JSON = { disallowComments: true, allowTrailingComma: false } as const;

/** Plain wording for each jsonc-parser error code. */
const SYNTAX_MESSAGES: Record<string, string> = {
  InvalidSymbol: "Invalid JSON: unexpected character.",
  InvalidNumberFormat: "Invalid JSON: this number is not written the way JSON allows.",
  PropertyNameExpected: "Invalid JSON: expected a property name in double quotes.",
  ValueExpected: "Invalid JSON: expected a value.",
  ColonExpected: "Invalid JSON: expected a colon after the property name.",
  CommaExpected: "Invalid JSON: expected a comma between entries.",
  CloseBraceExpected: "Invalid JSON: expected } to close the object.",
  CloseBracketExpected: "Invalid JSON: expected ] to close the array.",
  EndOfFileExpected: "Invalid JSON: unexpected text after the spec.",
  InvalidCommentToken:
    "JSON does not allow comments. Remove it so the spec works with JSON.parse everywhere.",
  UnexpectedEndOfComment: "JSON does not allow comments, and this one is never closed.",
  UnexpectedEndOfString: "Invalid JSON: this string is never closed.",
  UnexpectedEndOfNumber: "Invalid JSON: this number ends too early.",
  InvalidUnicode: "Invalid JSON: bad \\u escape in a string.",
  InvalidEscapeCharacter: "Invalid JSON: unknown escape in a string.",
  InvalidCharacter: "Invalid JSON: strings cannot hold raw control characters.",
};

const TRAILING_COMMA_MESSAGE =
  "JSON does not allow trailing commas. Remove the last comma so the spec works with JSON.parse everywhere.";

/** The authored text with any byte order mark removed, and how far ranges shift back into the original. */
type Source = { json: string; shift: number };

/** Checks the text and returns every problem and warning; never throws for bad input. */
export function checkSpec(text: string): CheckResult {
  const source = stripByteOrderMark(text);
  if (source.json.trim() === "") return { problems: [], warnings: [] };

  const tooDeep = nestingPastLimit(source.json);
  if (tooDeep !== undefined)
    return { problems: [deepNestingProblem(source, tooDeep)], warnings: [] };

  const syntaxErrors: ParseError[] = [];
  parse(source.json, syntaxErrors, STRICT_JSON);
  if (syntaxErrors.length > 0) {
    return { problems: syntaxErrors.map((error) => syntaxProblem(source, error)), warnings: [] };
  }

  // jsonc-parser's value treats "__proto__" as the prototype; JSON.parse keeps it as an own key.
  const authored: unknown = JSON.parse(source.json);
  const sugarWarnings: string[] = [];
  const problems = judgeSpec(authored, sugarWarnings).map((found) => specProblem(source, found));
  const warnings = sugarWarnings.map(warningProblem);
  if (problems.length > 0) return { problems, warnings };
  return { spec: authored as VizSpec, problems, warnings };
}

/**
 * Deepest nesting the checker accepts. Real specs stay under 20 levels; the parser,
 * the validator and json-locate all recurse, so far deeper text would overflow the stack.
 */
export const MAX_NESTING = 100;

/** Offset of the bracket that opens level MAX_NESTING + 1, ignoring brackets inside strings. */
function nestingPastLimit(json: string): number | undefined {
  let depth = 0;
  let inString = false;
  for (let offset = 0; offset < json.length; offset++) {
    const char = json[offset];
    if (inString) {
      if (char === "\\") offset++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "[" || char === "{") {
      depth++;
      if (depth > MAX_NESTING) return offset;
    } else if (char === "]" || char === "}") depth--;
  }
  return undefined;
}

function deepNestingProblem(source: Source, offset: number): Problem {
  return {
    severity: "error",
    code: "JSON_SYNTAX",
    message: `This JSON nests more than ${MAX_NESTING} levels deep, which no spec needs. Flatten it to check it.`,
    range: { offset: offset + source.shift, length: 1 },
  };
}

function stripByteOrderMark(text: string): Source {
  return text.startsWith(BYTE_ORDER_MARK)
    ? { json: text.slice(BYTE_ORDER_MARK.length), shift: BYTE_ORDER_MARK.length }
    : { json: text, shift: 0 };
}

function syntaxProblem(source: Source, error: ParseError): Problem {
  const code = printParseErrorCode(error.error);
  const message = closesAfterComma(source.json, error.offset)
    ? TRAILING_COMMA_MESSAGE
    : (SYNTAX_MESSAGES[code] ?? `Invalid JSON (${code}).`);
  return {
    severity: "error",
    code: "JSON_SYNTAX",
    message,
    range: { offset: error.offset + source.shift, length: error.length },
  };
}

/** True when the error sits on a closing bracket or brace whose previous token is a comma. */
function closesAfterComma(json: string, offset: number): boolean {
  const closer = json[offset];
  if (closer !== "]" && closer !== "}") return false;
  return json.slice(0, offset).trimEnd().endsWith(",");
}

/** One thing the library rejected, with the pointer into the spec when it has one. */
type Finding = { code: string; message: string; suggestion: string; path?: string };

/**
 * Runs the library's checks on the authored spec, and sugar expansion for its
 * warnings. When expansion throws (a removed v9 field, for one), the
 * validator's errors carry the paths; the thrown message stands in only when
 * the validator finds nothing.
 */
function judgeSpec(authored: unknown, sugarWarnings: string[]): Finding[] {
  try {
    expandSugar(authored, sugarWarnings);
  } catch (sugarFailure) {
    return sugarFailureFindings(authored, sugarFailure);
  }
  const { problems, raceFailure } = findSpecProblems(authored);
  if (raceFailure === undefined) return problems;
  return problems.map((error) => ({ ...error, code: "RACE_DATA" }));
}

function expandSugar(authored: unknown, sugarWarnings: string[]): void {
  if (isPlainObject(authored)) expandSpecSugar(authored, sugarWarnings, false);
}

function sugarFailureFindings(authored: unknown, sugarFailure: unknown): Finding[] {
  const { errors } = validateSpec(authored);
  if (errors.length > 0) return errors;
  const message = sugarFailure instanceof Error ? sugarFailure.message : String(sugarFailure);
  return [{ code: "SUGAR_FAILED", message, suggestion: "" }];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function specProblem(source: Source, finding: Finding): Problem {
  const problem: Problem = { severity: "error", code: finding.code, message: finding.message };
  if (finding.suggestion) problem.suggestion = finding.suggestion;
  if (finding.path === undefined) return problem;
  problem.path = finding.path;
  const range = locatePointer(source.json, finding.path);
  if (range) problem.range = shiftRange(range, source.shift);
  return problem;
}

function shiftRange(range: SourceRange, shift: number): SourceRange {
  return { offset: range.offset + shift, length: range.length };
}

function warningProblem(message: string): Problem {
  return { severity: "warning", code: "WARNING", message };
}
