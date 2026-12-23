/** Move a saved race's timing options from `race` to `playback`, their documented home. */
import type { PlaybackTimingConfig, RaceConfig } from '@opendata-ai/openchart-core';
import { specFamily } from '../compiler/spec-family';
import { validateSpec } from '../compiler/validate';
import { copyDocument, detachRecord, isPlainRecord, setOwn } from './document';
import { companionErrors } from './sequence-errors';
import type { MigrationOptions, MigrationResult } from './v9';

type Block = Record<string, unknown>;
type TimingField = keyof PlaybackTimingConfig & keyof RaceConfig;
type Changes = Required<Pick<MigrationResult, 'repairs' | 'notices'>>;

const TIMING_FIELDS = [
  'duration',
  'step',
  'gaps',
  'holdEnd',
  'loop',
  'autoplay',
  'controls',
  'period',
] satisfies TimingField[];

/** Either one sets the run length, so a race can carry only one of them. */
const RUN_LENGTH: TimingField[] = ['duration', 'step'];

function isSet(block: Block, field: string): boolean {
  return Object.hasOwn(block, field) && block[field] !== undefined;
}

/** A value short enough for a notice. The value itself stays in the document. */
function describeValue(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (!isPlainRecord(value)) return Array.isArray(value) ? 'an array' : String(value);
  const { format } = value;
  return Object.keys(value).length === 1 && typeof format === 'string'
    ? `{ format: ${JSON.stringify(format)} }`
    : 'an object';
}

/** The options already set that `race.<field>` cannot share a playback block with. */
function conflictsWith(field: TimingField, race: Block, playback: Block): string[] {
  const rivals = RUN_LENGTH.includes(field) ? RUN_LENGTH : [field];
  return [
    ...rivals.filter((rival) => rival !== field && isSet(race, rival)).map((key) => `race.${key}`),
    ...rivals.filter((rival) => isSet(playback, rival)).map((key) => `playback.${key}`),
  ];
}

/** True when `period` holds only what a race reads. Playback also accepts a `position`. */
function isRacePeriod(period: unknown): boolean {
  return (
    period === false ||
    (isPlainRecord(period) && Object.keys(period).every((key) => key === 'format'))
  );
}

/** Why a field has to stay in `race`, or undefined when it can move. */
function reviewReason(field: TimingField, race: Block, playback: Block): string | undefined {
  const conflicts = conflictsWith(field, race, playback);
  if (conflicts.length) {
    const verb = conflicts.length === 1 ? 'is' : 'are';
    return `${conflicts.join(' and ')} ${verb} also set. Keep the value you want in playback and remove the others.`;
  }
  if (field === 'period' && !isRacePeriod(race.period))
    return 'a race period is false or an object with only a format. Correct it, then move it to playback.period.';
  return undefined;
}

function moveTiming(spec: Block, race: Block, fields: TimingField[], changes: Changes): Block {
  const hasPlayback = isSet(spec, 'playback');
  const authored = hasPlayback ? spec.playback : {};
  if (!isPlainRecord(authored)) {
    changes.notices.push({
      path: '/playback',
      message:
        'The race timing was not moved because playback is not a plain object. Correct playback, then migrate again.',
    });
    return spec;
  }

  // Decide every field against the authored blocks, so a move cannot create or hide a conflict.
  const movable = fields.filter((field) => {
    const reason = reviewReason(field, race, authored);
    if (reason === undefined) return true;
    changes.notices.push({
      path: `/race/${field}`,
      message: `race.${field} (${describeValue(race[field])}) was not moved: ${reason}`,
    });
    return false;
  });
  if (movable.length === 0) return spec;

  // A data row or the other block can share these objects, so edit detached copies.
  const result = detachRecord(spec);
  const kept = detachRecord(race);
  const playback = detachRecord(authored);
  if (!hasPlayback)
    changes.repairs.push({
      path: '/playback',
      from: undefined,
      to: {},
      reason: 'Created a playback block for the race timing.',
    });
  for (const field of movable) {
    const value = kept[field];
    delete kept[field];
    setOwn(playback, field, value);
    changes.repairs.push(
      {
        path: `/race/${field}`,
        from: copyDocument(value),
        to: undefined,
        reason: `Race timing belongs in playback. The value moved to playback.${field}.`,
      },
      {
        path: `/playback/${field}`,
        from: undefined,
        to: copyDocument(value),
        reason: `Holds the value moved from race.${field}.`,
      },
    );
  }
  setOwn(result, 'playback', playback);
  if (Object.keys(kept).length > 0) {
    setOwn(result, 'race', kept);
  } else {
    // Every race option has a default, so an empty block and an absent one mean the same.
    delete result.race;
    changes.repairs.push({
      path: '/race',
      from: {},
      to: undefined,
      reason: 'Removed the race block because every option in it moved to playback.',
    });
  }
  return result;
}

function migrateRace(spec: unknown, changes: Changes): unknown {
  if (!isPlainRecord(spec) || specFamily(spec) !== 'race') return spec;
  const { race } = spec;
  if (!isPlainRecord(race)) {
    if (
      race &&
      typeof race === 'object' &&
      TIMING_FIELDS.some((field) => isSet(race as Block, field))
    )
      changes.notices.push({
        path: '/race',
        message:
          'The race timing was not moved because race is not a plain object. Correct race, then migrate again.',
      });
    return spec;
  }
  const fields = TIMING_FIELDS.filter((field) => isSet(race, field));
  return fields.length ? moveTiming(spec, race, fields, changes) : spec;
}

/**
 * Move a saved race's timing options from `race` to `playback` on a copy.
 *
 * Moves `duration`, `step`, `gaps`, `holdEnd`, `loop`, `autoplay`, `controls` and `period`, with
 * explicit `false` and `0` values kept. `top`, `swap`, `rescale` and `summary` stay in `race`, and
 * a `race` block left empty by the moves is removed. The race plays the same before and after.
 * `repairs` holds both ends of each move, so applying `from` in reverse order restores the input.
 *
 * An option that conflicts is left where it is: the same option in both blocks (even with equal
 * values), or `duration` and `step` together in any combination of blocks. The report then has
 * `valid: false`, the validator's errors, and a notice at each `race` option to review. Other
 * options still move.
 *
 * Running it again changes nothing. Other visualization families come back unchanged. Pass kind
 * 'sequence' to check a companion, which holds no race timing. The stripUnknown option has no
 * effect here.
 */
export function migrateRaceTiming(input: unknown, options: MigrationOptions = {}): MigrationResult {
  const copy = copyDocument(input);
  const changes: Changes = { repairs: [], notices: [] };
  const sequence = options?.kind === 'sequence';
  const spec = sequence ? copy : migrateRace(copy, changes);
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
