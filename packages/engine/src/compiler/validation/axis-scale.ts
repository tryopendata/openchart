import type { ValidationError } from '../types';

const QUANTITATIVE_SCALES = new Set(['linear', 'log', 'pow', 'sqrt', 'symlog']);
const TIME_INTERVALS = ['year', 'quarter', 'month', 'week', 'day', 'hour', 'minute'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(errors: ValidationError[], path: string, message: string, suggestion: string) {
  errors.push({ code: 'INVALID_VALUE', path, message, suggestion });
}

function validateEnds(
  scale: Record<string, unknown>,
  quantitative: boolean,
  name: string,
  errors: ValidationError[],
) {
  const label = `encoding.${name}.scale`;
  const path = `/encoding/${name}/scale`;
  const { domainMin, domainMax } = scale;
  if (domainMin === undefined && domainMax === undefined) return;
  if (!quantitative) {
    invalid(
      errors,
      path,
      `${label}.domainMin and domainMax apply to quantitative scales only. Use scale.domain for other scales.`,
      'Use scale.domain for this channel.',
    );
    return;
  }
  for (const end of ['domainMin', 'domainMax']) {
    const value = scale[end];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value)))
      invalid(
        errors,
        `${path}/${end}`,
        `${label}.${end} must be a finite number.`,
        'Use a finite numeric endpoint.',
      );
  }
  if (scale.domain !== undefined)
    invalid(
      errors,
      path,
      `Use either ${label}.domain or domainMin/domainMax, not both.`,
      'Remove domain or the individual endpoints.',
    );
  if (typeof domainMin === 'number' && typeof domainMax === 'number' && domainMin >= domainMax)
    invalid(
      errors,
      path,
      `${label}.domainMin must be less than domainMax.`,
      'Set the lower endpoint below the upper endpoint.',
    );
}

function validateStep(
  step: unknown,
  quantitative: boolean,
  temporal: boolean,
  name: string,
  errors: ValidationError[],
) {
  if (step === undefined) return;
  const label = `encoding.${name}.axis.tickStep`;
  const path = `/encoding/${name}/axis/tickStep`;
  if (!quantitative && !temporal) {
    invalid(
      errors,
      path,
      `${label} applies to quantitative and temporal axes only.`,
      'Remove tickStep from this channel.',
    );
  } else if (quantitative) {
    if (typeof step !== 'number')
      invalid(
        errors,
        path,
        `${label} on a quantitative axis takes a number.`,
        'Use a numeric distance between ticks.',
      );
    else if (!Number.isFinite(step) || step <= 0)
      invalid(
        errors,
        path,
        `${label} must be a positive number.`,
        'Use a finite number greater than zero.',
      );
  } else if (!isRecord(step)) {
    invalid(
      errors,
      path,
      `${label} on a temporal axis takes { interval, step }, such as { interval: 'month', step: 3 }.`,
      'Use an interval object for temporal ticks.',
    );
  } else {
    if (typeof step.interval !== 'string' || !TIME_INTERVALS.includes(step.interval))
      invalid(
        errors,
        `${path}/interval`,
        `${label}.interval must be one of ${TIME_INTERVALS.join(', ')}.`,
        'Choose a supported calendar interval.',
      );
    if (
      step.step !== undefined &&
      (typeof step.step !== 'number' || !Number.isInteger(step.step) || step.step <= 0)
    )
      invalid(
        errors,
        `${path}/step`,
        `${label}.step must be a positive whole number.`,
        'Use a positive integer interval count.',
      );
  }
}

/** Validate authored x/y tick steps and one-sided quantitative scale domains. */
export function validateAxisScaleOptions(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  if (!isRecord(spec.encoding)) return;
  for (const name of ['x', 'y']) {
    const channel = spec.encoding[name];
    if (!isRecord(channel)) continue;
    const scale = isRecord(channel.scale) ? channel.scale : {};
    const quantitative =
      channel.type === 'quantitative' &&
      (scale.type === undefined ||
        (typeof scale.type === 'string' && QUANTITATIVE_SCALES.has(scale.type)));
    validateEnds(scale, quantitative, name, errors);
    if (isRecord(channel.axis))
      validateStep(channel.axis.tickStep, quantitative, channel.type === 'temporal', name, errors);
  }
}
