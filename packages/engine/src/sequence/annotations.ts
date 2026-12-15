/** Resolve destination notes from the active base and the sequence's temporary definitions. */
import type {
  Annotation,
  ChartSpec,
  DataRow,
  SequenceAnnotation,
  SequenceDiagnostic,
  SequenceReference,
  SequenceResult,
} from '@opendata-ai/openchart-core';
import { normalizeAnnotations } from '../compiler/normalize';
import { failure, success } from './diagnostics';
import { visibleRows } from './observations';
import { resolvePoint } from './point';
import type { Selection, SequenceContext, SequenceDomains } from './types';

/** Reserve IDs at every width, including base notes replaced at the current breakpoint. */
function reservedIds(spec: ChartSpec): Set<string> {
  const ids = new Set<string>();
  const lists = [
    spec.annotations,
    ...Object.values(spec.overrides ?? {}).map((bp) => bp?.annotations),
  ];
  for (const notes of lists) {
    if (!Array.isArray(notes)) continue;
    for (const note of notes) if (typeof note?.id === 'string') ids.add(note.id);
  }
  return ids;
}

function annotationIds(notes: { id?: string }[], path: string): SequenceResult<Set<string>> {
  const ids = new Set<string>();
  for (const [index, { id }] of notes.entries()) {
    if (typeof id !== 'string' || !id.trim()) {
      return failure(
        'invalid-annotation-id',
        `${path}[${index}].id`,
        'Sequence charts require a stable ID for every annotation.',
        'Give this annotation a nonblank string ID.',
      );
    }
    if (ids.has(id)) {
      return failure(
        'duplicate-annotation-id',
        `${path}[${index}].id`,
        `Annotation ID "${id}" occurs more than once in this list.`,
        'Give each annotation in the list a unique ID.',
      );
    }
    ids.add(id);
  }
  return success(ids);
}

/** Active notes need stable identities even before a companion has been authored. */
export function activeAnnotationIds(context: SequenceContext): SequenceResult<Set<string>> {
  const { breakpoint, annotationsInline } = context.prepared;
  const path = annotationsInline ? `base.overrides.${breakpoint}.annotations` : 'base.annotations';
  return annotationIds(context.base.annotations, path);
}

function availableIds(
  context: SequenceContext,
  definitions: SequenceAnnotation[],
): SequenceResult<Set<string>> {
  const base = activeAnnotationIds(context);
  if (!base.ok) return base;
  const temporary = annotationIds(definitions, 'annotations');
  if (!temporary.ok) return temporary;
  const reserved = reservedIds(context.spec);
  for (const [index, { id }] of definitions.entries()) {
    if (reserved.has(id)) {
      return failure(
        'annotation-collision',
        `annotations[${index}].id`,
        `Annotation ID "${id}" is already used by the chart.`,
        'Choose an ID unused by the base chart and all breakpoint overrides.',
      );
    }
  }
  return success(new Set([...base.value, ...temporary.value]));
}

function visibilityById(
  refs: SequenceReference[],
  available: Set<string>,
): SequenceResult<Map<string, boolean>> {
  const visibility = new Map<string, boolean>();
  for (const [index, { ref, visible }] of refs.entries()) {
    const path = `spec.annotations[${index}].ref`;
    if (!available.has(ref)) {
      return failure(
        'unknown-annotation',
        path,
        `Annotation "${ref}" is unavailable at this width.`,
        'Reference an active chart annotation or a sequence definition.',
      );
    }
    if (visibility.has(ref)) {
      return failure(
        'duplicate-reference',
        path,
        `Annotation "${ref}" is referenced more than once in this view.`,
        'Keep a single visibility setting for this annotation.',
      );
    }
    visibility.set(ref, visible ?? true);
  }
  return success(visibility);
}

function normalizeNote(note: Annotation, path: string, warnings: SequenceDiagnostic[]): Annotation {
  const messages: string[] = [];
  const [normalized] = normalizeAnnotations([note], messages);
  for (const message of messages) {
    warnings.push({
      code: 'chart-warning',
      path,
      message,
      suggestion: 'Check the annotation settings.',
    });
  }
  return normalized;
}

/** Resolve each view independently, preserving source order for responsive thinning. */
export function resolveSequenceAnnotations(
  context: SequenceContext,
  selection: Selection,
  domains: SequenceDomains,
  definitions: SequenceAnnotation[],
  refs: SequenceReference[],
): SequenceResult<Annotation[]> {
  const ids = availableIds(context, definitions);
  if (!ids.ok) return ids;
  const visibility = visibilityById(refs, ids.value);
  if (!visibility.ok) return visibility;
  const notes = context.base.annotations.filter((note) => visibility.value.get(note.id!) !== false);
  const warnings: SequenceDiagnostic[] = [];
  let rows: DataRow[] | undefined;
  for (const [index, note] of definitions.entries()) {
    if (!visibility.value.get(note.id)) continue;
    const path = `annotations[${index}]`;
    let annotation: Annotation;
    if ('point' in note) {
      rows ??= visibleRows(selection.rows, context, domains);
      const bound = resolvePoint(note, rows, context.fields);
      if (!bound.ok) {
        return {
          ok: false,
          diagnostics: bound.diagnostics.map((d) => ({ ...d, path: `${path}.${d.path}` })),
        };
      }
      annotation = bound.value;
    } else annotation = note;
    notes.push(normalizeNote(annotation, path, warnings));
  }
  return success(notes, warnings);
}
