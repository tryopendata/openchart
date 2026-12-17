/** Resolve a complete timeline once. Subsequent random access is a map lookup. */
import {
  type CompileOptions,
  type SequenceDiagnostic,
  type SequenceResult,
  type SequenceSpec,
  type SequenceViewSpec,
  sequenceSchedule,
} from '@opendata-ai/openchart-core';
import { reportThemeSources } from '../compile/theme-sources';
import { normalizePaint } from '../paint/normalize';
import { resolveSequenceAnnotations } from './annotations';
import { prepareBase } from './base';
import { failure, success } from './diagnostics';
import { resolveDomains } from './domains';
import { preflight } from './preflight';
import { selectSeries } from './selection';
import { compileTarget, noteWarnings } from './target';
import type { PreparedSequence, SequenceContext, SequenceTarget } from './types';
import { validateSequence } from './validate';

function destination(
  context: SequenceContext,
  spec: SequenceSpec,
  id: string,
  view: SequenceViewSpec,
): SequenceResult<SequenceTarget> {
  const selection = selectSeries(context, view);
  if (!selection.ok) return selection;
  const bounds = resolveDomains(context, selection.value, view);
  if (!bounds.ok) return bounds;
  const notes = resolveSequenceAnnotations(
    context,
    selection.value,
    bounds.value,
    spec.annotations ?? [],
    view.annotations ?? [],
  );
  if (!notes.ok) return notes;
  const source = (index: number) => {
    const note = notes.value[index];
    const authored = spec.annotations?.findIndex((item) => item.id === note?.id) ?? -1;
    if (authored >= 0) return `annotations[${authored}]`;
    const base = context.base.annotations.findIndex((item) => item.id === note?.id);
    const { annotationsInline, breakpoint } = context.prepared;
    return annotationsInline
      ? `base.overrides.${breakpoint}.annotations[${base}]`
      : `base.annotations[${base}]`;
  };
  if (!Object.keys(view).length) {
    return success({ ...context.base, id }, [
      ...notes.warnings,
      ...noteWarnings(id, context.base.annotations, context.base.layout, source),
    ]);
  }
  const target = compileTarget(context, id, selection.value, bounds.value, notes.value, source);
  if (!target.ok) return target;
  const annotationPaths = notes.value.map((_, index) => {
    const path = source(index);
    return (path.startsWith('base.') ? path.slice(4) : `.sequence.${path}`)
      .replaceAll('.', '/')
      .replace(/\[(\d+)\]$/, '/$1');
  });
  return success({ ...target.value, annotationPaths }, [
    ...selection.warnings,
    ...bounds.warnings,
    ...notes.warnings,
    ...target.warnings,
  ]);
}

function locate(diagnostic: SequenceDiagnostic, root: string, stepId: string): SequenceDiagnostic {
  const { path } = diagnostic;
  const fullPath = /^(base\b|annotations\[|steps\[|intro\b|options\b)/.test(path)
    ? path
    : [root, /^(spec\b)/.test(path) ? '' : 'spec', path].filter(Boolean).join('.');
  const located = { ...diagnostic, path: fullPath, stepId };
  if (diagnostic.cause !== undefined)
    Object.defineProperty(located, 'cause', { value: diagnostic.cause });
  return located;
}

/** Validate the companion and resolve all views against one responsive base. */
export function prepareSequence(
  base: unknown,
  input: unknown,
  options?: CompileOptions,
): SequenceResult<PreparedSequence> {
  if (!options) return prepareCheckedSequence(base, input);
  // A failed preparation keeps no view, so it reports no theme fallback either.
  return reportThemeSources(
    options,
    (checked) => prepareCheckedSequence(base, input, checked),
    (result) => (result.ok ? result.value.base.layout.dimensions : undefined),
  );
}

function prepareCheckedSequence(
  base: unknown,
  input: unknown,
  options?: CompileOptions,
): SequenceResult<PreparedSequence> {
  const validated = validateSequence(input);
  if (!validated.ok) return validated;
  const clock = sequenceSchedule(validated.value);
  if (!clock.ok) return clock;
  const prepared = prepareBase(base, options);
  if (!prepared.ok) return prepared;
  const context = prepared.value;
  // Notes share the base chart's effective ink. Resolve the authored list
  // once, before a step selects, reorders or projects its annotations.
  const spec = validated.value.annotations?.length
    ? normalizePaint({ ...validated.value, theme: context.spec.theme }, context.prepared.options)
        .spec
    : validated.value;
  const warnings = [...validated.warnings, ...prepared.warnings];
  const targets = new Map<string, SequenceTarget>();
  let previous = context.base;
  for (const [index, { id, durationMs }] of clock.value.intervals.entries()) {
    const root = index === 0 ? 'intro' : `steps[${index - 1}]`;
    const view = index === 0 ? (spec.intro?.spec ?? {}) : spec.steps[index - 1].spec;
    try {
      const result = destination(context, spec, id, view);
      if (!result.ok)
        return { ok: false, diagnostics: result.diagnostics.map((d) => locate(d, root, id)) };
      const target = result.value;
      if (context.capability.motion && durationMs > 0) {
        const pair = preflight(index === 0 ? target : previous, target);
        if (!pair.ok)
          return { ok: false, diagnostics: pair.diagnostics.map((d) => locate(d, root, id)) };
      }
      warnings.push(...result.warnings.map((d) => locate(d, root, id)));
      targets.set(id, target);
      previous = target;
    } catch (cause) {
      return failure(
        'invalid-target',
        `${root}.spec`,
        cause instanceof Error ? cause.message : 'Failed to prepare this view.',
        'Check the chart at this size.',
        id,
        cause,
      );
    }
  }
  return success(
    {
      durationMs: clock.value.durationMs,
      schedule: clock.value,
      base: context.base,
      introStyle: spec.intro?.style ?? 'none',
      motion: context.capability.motion,
      resolveStep(id: string) {
        const target = targets.get(id);
        return target
          ? success(target)
          : failure(
              'unknown-step',
              'id',
              'No destination has this ID.',
              'Choose intro or a step ID from this sequence.',
              typeof id === 'string' ? id : undefined,
            );
      },
    },
    warnings,
  );
}
