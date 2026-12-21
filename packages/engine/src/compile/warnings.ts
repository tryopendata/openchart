/** Advisory warnings keep their authored identity until the public string boundary. */
import { authoredPath, type LeafOrigin } from '../compiler/layer-scope';

/** Private option carried by object spread through derived compiles. */
export const WARNINGS = Symbol('warnings');

/** A public warning callback. */
export type WarnSink = (message: string) => void;

/** One authored occurrence, which can surface in multiple preparation or layout passes. */
export interface SpecWarning {
  code: string;
  path: string;
  message: string;
  leaf?: string;
  occurrence?: string | number;
}

/** Receives structured warnings before presentation. */
export interface WarningScope {
  /** Figure-level authors shared by multiple layer leaves. */
  root?: Record<string, unknown>;
  report(warning: SpecWarning): void;
}

/** Direct sugar and normalization calls can still collect into their public string arrays. */
export type WarningTarget = WarningScope | string[] | WarnSink;

/** Send one advisory to the enclosing compile or a standalone consumer. */
export function advise(
  target: WarningTarget,
  code: string,
  path: string,
  message: string,
  occurrence?: string | number,
): void {
  if (Array.isArray(target)) target.push(message);
  else if (typeof target === 'function') target(message);
  else target.report({ code, path, message, occurrence });
}

const valueFormatWarned = new WeakSet<WarnSink>();

/** Share a scope only within one invocation. Only the tile map alias survives across calls. */
export function warningScope(sink: WarnSink = console.warn, output?: string[]): WarningScope {
  const seen = new Set<string>();
  return {
    report({ code, path, leaf, occurrence, message }) {
      const key = JSON.stringify([code, path, leaf, occurrence]);
      if (seen.has(key)) return;
      seen.add(key);
      output?.push(message);
      if (code === 'deprecated-value-format') {
        if (valueFormatWarned.has(sink)) return;
        valueFormatWarned.add(sink);
      }
      sink(message);
    },
  };
}

/** Hold advisories until validation succeeds or a measurement becomes the final layout. */
export function deferWarnings(scope: WarningScope) {
  const pending: SpecWarning[] = [];
  return {
    report(warning: SpecWarning) {
      pending.push(warning);
    },
    release() {
      for (const warning of pending) scope.report(warning);
    },
  };
}

/** Resolve relative chart paths before comparing occurrences from different leaves. */
export function chartWarnings(
  scope: WarningScope,
  origin?: LeafOrigin & { frame?: string },
  override?: { breakpoint: string; encoding?: unknown },
): WarningScope {
  if (!origin && !override) return scope;
  return {
    report(warning) {
      const { path } = warning;
      const [, field, channel, property] = path.split('/');
      const patch = (override?.encoding as Record<string, object> | undefined)?.[channel];
      const leaf = origin?.path ?? '';
      const shared = warning.code === 'locale' || field === 'frame' || field === 'annotations';
      let source = origin ? authoredPath(origin.scope, leaf, path) : path;
      if (
        field === 'encoding' &&
        patch &&
        typeof patch === 'object' &&
        (Object.hasOwn(patch, property) || 'field' in patch)
      )
        source = `${leaf}/overrides/${override?.breakpoint}${path}`;
      if (field === 'labels' && origin) source = origin.labels + path;
      if (field === 'options' || (shared && scope.root?.[field] !== undefined)) source = path;
      if (field === 'frame' && origin?.frame !== undefined) source = origin.frame + path;
      scope.report({ ...warning, path: source, leaf: shared ? undefined : leaf });
    },
  };
}

/** A layout producer returns advisories in occurrence order for each pass. */
export function layoutWarnings(
  options: { [WARNINGS]?: WarningScope; onWarn?: WarnSink },
  code: string,
  path: string,
  messages: string[],
): void {
  for (const [index, message] of messages.entries()) {
    advise(options[WARNINGS] ?? options.onWarn ?? console.warn, code, path, message, index);
  }
}
