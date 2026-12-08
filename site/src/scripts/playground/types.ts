/**
 * Shared shapes for the playground's modules: problems with their source
 * ranges, the result of checking the editor text, where the initial text came
 * from, the editor seam, and the templates the empty state offers.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";

/** A span of the editor text, in UTF-16 code units from the start. */
export type SourceRange = { offset: number; length: number };

export type ProblemSeverity = "error" | "warning";

/** One thing the reader should fix or know about, shown in the problems list. */
export type Problem = {
  severity: ProblemSeverity;
  /** A ValidationErrorCode, or JSON_SYNTAX, SUGAR_FAILED, RACE_DATA, MOUNT_FAILED, LINK_DECODE, SOURCE_FETCH or WARNING. */
  code: string;
  message: string;
  suggestion?: string;
  /** RFC 6901 pointer into the authored spec, when the problem has one. */
  path?: string;
  range?: SourceRange;
  /** A link the problem offers, such as the prefilled issue for a mount failure. */
  link?: { label: string; href: string };
};

/**
 * The verdict on the editor text. `spec` is set only when there are no problems.
 * `warnings` holds sugar warnings; the stage adds compile warnings from a fresh
 * `onWarn` sink per mount, and the problems list dedupes the two by message.
 */
export type CheckResult = { spec?: VizSpec; problems: Problem[]; warnings: Problem[] };

/** Where the editor's first text came from. */
export type LoadedSource =
  | { kind: "spec" | "json"; text: string }
  | { kind: "src"; text: string; url: string }
  | { kind: "draft" | "sample"; text: string };

/** The editor behind a small interface, so the textarea and CodeMirror are interchangeable. */
export interface EditorHandle {
  getText(): string;
  setText(text: string): void;
  /** Calls the listener on every edit by the reader. Returns an unsubscribe function. */
  onChange(listener: (text: string) => void): () => void;
  select(range: SourceRange): void;
  setDiagnostics(problems: readonly Problem[]): void;
  focus(): void;
}

/** A one-click starting spec from the demo registry. */
export type Template = { id: string; title: string; text: string };
