/** Restore the horizontal position of saved v9 callouts whose origin moved to the left edge. */
import {
  CALLOUT_MAX_WIDTH_EM,
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_ANNOTATION_FONT_WEIGHT,
} from '../annotations/constants';
import { heuristicMeasure, measureRichLine } from '../annotations/geometry';
import { specFamily } from '../compiler/spec-family';
import { validateSpec } from '../compiler/validate';
import { validateSequence } from '../sequence/validate';
import { copyDocument, detachRecord, isPlainRecord, setOwn } from './document';
import { sequenceError } from './sequence-errors';
import type { MigrationOptions, MigrationResult } from './v9';

type Fields = Record<string, unknown>;
type Changes = Required<Pick<MigrationResult, 'repairs' | 'notices'>>;

function singleLineWidth(note: Fields, text: string, fontSize: number, fontWeight: number) {
  if (
    note.maxWidth !== undefined ||
    note.subtitle !== undefined ||
    /[\r\n]/.test(text) ||
    !text.trim() ||
    fontSize <= 0 ||
    fontWeight <= 0
  )
    return undefined;

  const width = measureRichLine(text, { fontSize, fontWeight }, heuristicMeasure);
  return width < CALLOUT_MAX_WIDTH_EM * fontSize ? width : undefined;
}

function centeredCallout(note: unknown) {
  if (!isPlainRecord(note) || note.type !== 'text') return;
  // In v9, drop-line labels sat beside the line and bypassed block centering.
  const connector = isPlainRecord(note.connector) ? note.connector.type : note.connector;
  if (connector === 'drop-line') return;
  const {
    anchor,
    offset,
    text,
    fontSize = DEFAULT_ANNOTATION_FONT_SIZE,
    fontWeight = DEFAULT_ANNOTATION_FONT_WEIGHT,
  } = note;
  if ((anchor !== 'top' && anchor !== 'bottom') || !isPlainRecord(offset)) return;
  const { dx = 0, dy = 0 } = offset;
  if (
    typeof text !== 'string' ||
    typeof fontSize !== 'number' ||
    typeof fontWeight !== 'number' ||
    typeof dx !== 'number' ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(fontSize) ||
    !Number.isFinite(fontWeight)
  )
    return;
  return { note, offset, dx, width: singleLineWidth(note, text, fontSize, fontWeight) };
}

function repairCallout(value: unknown, path: string, changes: Changes) {
  const callout = centeredCallout(value);
  if (!callout) return value;
  const { note, offset, dx, width } = callout;
  const to = width === undefined ? undefined : dx - width / 2;
  if (!Number.isFinite(to)) {
    changes.notices.push({
      path,
      message:
        'Check this callout visually. Its single-line width could not be established, so the offset is unchanged.',
    });
    return note;
  }

  const shifted = detachRecord(offset);
  setOwn(shifted, 'dx', to);
  const repaired = detachRecord(note);
  setOwn(repaired, 'offset', shifted);
  changes.repairs.push({
    path: `${path}/offset/dx`,
    from: offset.dx,
    to,
    reason: 'Subtract half the text width to preserve the centered v9 callout position.',
  });
  return repaired;
}

function repairAnnotations(owner: Fields, path: string, changes: Changes) {
  // A data row or a second breakpoint can share any part of this path.
  const copy = detachRecord(owner);
  if (!Array.isArray(owner.annotations)) return copy;
  const notes = owner.annotations.map((note, index) =>
    repairCallout(note, `${path}/annotations/${index}`, changes),
  );
  setOwn(copy, 'annotations', notes);
  return copy;
}

function repairChart(
  spec: unknown,
  path: string,
  changes: Changes,
  ancestors = new Map<Fields, Fields>(),
): unknown {
  if (!isPlainRecord(spec)) return spec;
  const family = specFamily(spec);
  if (family !== 'chart' && family !== 'layer') return spec;
  // Preserve a cycle for the validator without revisiting it or skipping shared leaves.
  if (ancestors.has(spec)) return ancestors.get(spec);
  const chart = repairAnnotations(spec, path, changes);
  if (Array.isArray(spec.layer)) {
    ancestors.set(spec, chart);
    const children = spec.layer.map((child, index) =>
      repairChart(child, `${path}/layer/${index}`, changes, ancestors),
    );
    ancestors.delete(spec);
    setOwn(chart, 'layer', children);
  } else if (isPlainRecord(spec.overrides)) {
    const overrides = detachRecord(spec.overrides);
    for (const key of ['compact', 'medium', 'full']) {
      const override = overrides[key];
      if (!isPlainRecord(override)) continue;
      setOwn(overrides, key, repairAnnotations(override, `${path}/overrides/${key}`, changes));
    }
    setOwn(chart, 'overrides', overrides);
  }
  return chart;
}

function companionErrors(spec: unknown) {
  const checked = validateSequence(spec);
  return checked.ok ? [] : checked.diagnostics.map((diagnostic) => sequenceError(diagnostic, spec));
}

/**
 * Repair saved top and bottom callout offsets on a copy of an original v9 document.
 *
 * Run once. The document has no migration marker, so applying this again shifts repaired
 * callouts a second time. The width estimate assumes a single line. Check the result at
 * the original chart width, since v9 could wrap even short notes on narrow charts.
 *
 * Pass kind 'sequence' for a companion. Other kinds default to visualization validation.
 * Only offsets change. The stripUnknown option has no effect here.
 */
export function migrateSpecV10(input: unknown, options: MigrationOptions = {}): MigrationResult {
  const copy = copyDocument(input);
  const changes: Changes = { repairs: [], notices: [] };
  const sequence = options?.kind === 'sequence';
  let spec = copy;
  if (isPlainRecord(copy)) {
    spec = sequence ? repairAnnotations(copy, '', changes) : repairChart(copy, '', changes);
  }
  const errors = sequence ? companionErrors(spec) : validateSpec(spec).errors;
  const report: MigrationResult = {
    spec,
    valid: errors.length === 0,
    repairs: changes.repairs,
    errors,
  };
  if (changes.notices.length) report.notices = changes.notices;
  return report;
}
