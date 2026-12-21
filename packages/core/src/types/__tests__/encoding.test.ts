import { describe, expect, it } from 'vitest';
import { MARK_ENCODING_RULES } from '../encoding';
import type { MarkType } from '../spec';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getChannelNames(markType: MarkType): string[] {
  return Object.keys(MARK_ENCODING_RULES[markType]);
}

function getRequiredChannels(markType: MarkType): string[] {
  return Object.entries(MARK_ENCODING_RULES[markType])
    .filter(([, rule]) => rule.required)
    .map(([ch]) => ch);
}

function getOptionalChannels(markType: MarkType): string[] {
  return Object.entries(MARK_ENCODING_RULES[markType])
    .filter(([, rule]) => !rule.required)
    .map(([ch]) => ch);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** Every mark type the spec grammar accepts, listed independently of the rules table. */
const ALL_MARK_TYPES: MarkType[] = [
  'arc',
  'area',
  'bar',
  'beeswarm',
  'calendar',
  'circle',
  'density',
  'errorbar',
  'histogram',
  'line',
  'lollipop',
  'parliament',
  'point',
  'range',
  'rect',
  'rule',
  'text',
  'tick',
  'waffle',
];

/** Shared optional channels every mark accepts. */
const COMMON = ['description', 'detail', 'opacity', 'tooltip'];

/**
 * The full channel inventory: what the validator demands and what it lets
 * through. A channel missing here is rejected on a valid spec; an extra one
 * lets an unsupported channel through validation.
 */
const CHANNEL_INVENTORY: Record<MarkType, { required: string[]; optional: string[] }> = {
  arc: { required: ['color', 'theta'], optional: [...COMMON, 'size', 'x', 'y'] },
  area: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'y2'] },
  bar: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'time', 'x2', 'y2'] },
  beeswarm: { required: [], optional: [...COMMON, 'color', 'size', 'x', 'y'] },
  calendar: { required: ['color', 'x'], optional: [...COMMON, 'size', 'y'] },
  circle: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'time'] },
  density: { required: ['x'], optional: [...COMMON, 'color', 'size', 'y'] },
  errorbar: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'x2', 'y2'] },
  histogram: { required: ['x'], optional: [...COMMON, 'color', 'size', 'y'] },
  line: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'strokeDash'] },
  lollipop: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size'] },
  parliament: { required: ['color', 'y'], optional: [...COMMON, 'size', 'theta', 'x'] },
  point: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'time'] },
  range: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'x2', 'y2'] },
  rect: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size', 'x2', 'y2'] },
  rule: {
    required: [],
    optional: [...COMMON, 'color', 'size', 'strokeDash', 'x', 'x2', 'y', 'y2'],
  },
  text: { required: ['text'], optional: [...COMMON, 'color', 'size', 'x', 'y'] },
  tick: { required: ['x', 'y'], optional: [...COMMON, 'color', 'size'] },
  waffle: { required: ['color', 'y'], optional: [...COMMON, 'size', 'theta', 'x'] },
};

describe('MARK_ENCODING_RULES', () => {
  it('has rules for every mark type and nothing else', () => {
    expect(Object.keys(MARK_ENCODING_RULES).sort()).toEqual(ALL_MARK_TYPES);
  });

  it.each(ALL_MARK_TYPES)('declares exactly the required and optional channels of %s', (type) => {
    expect({
      required: getRequiredChannels(type).sort(),
      optional: getOptionalChannels(type).sort(),
    }).toEqual({
      required: CHANNEL_INVENTORY[type].required,
      optional: [...CHANNEL_INVENTORY[type].optional].sort(),
    });
  });

  it('every mark type has x, y, color, size, and detail channels', () => {
    const baseChannels = ['x', 'y', 'color', 'size', 'detail'];
    for (const type of ALL_MARK_TYPES) {
      expect(getChannelNames(type), type).toEqual(expect.arrayContaining(baseChannels));
    }
  });
});

describe('bar encoding rules', () => {
  it('requires x and y', () => {
    expect(getRequiredChannels('bar')).toContain('x');
    expect(getRequiredChannels('bar')).toContain('y');
  });

  it('supports x2 and y2 as optional', () => {
    expect(getOptionalChannels('bar')).toContain('x2');
    expect(getOptionalChannels('bar')).toContain('y2');
  });

  it('supports opacity, tooltip, detail', () => {
    const optionals = getOptionalChannels('bar');
    expect(optionals).toContain('opacity');
    expect(optionals).toContain('tooltip');
    expect(optionals).toContain('detail');
  });

  it('does not support shape, strokeDash, text, theta, href, order, radius', () => {
    const channels = getChannelNames('bar');
    expect(channels).not.toContain('shape');
    expect(channels).not.toContain('strokeDash');
    expect(channels).not.toContain('text');
    expect(channels).not.toContain('theta');
    expect(channels).not.toContain('href');
    expect(channels).not.toContain('order');
    expect(channels).not.toContain('radius');
  });
});

describe('line encoding rules', () => {
  it('requires x (temporal/ordinal/quantitative) and y (quantitative)', () => {
    const rules = MARK_ENCODING_RULES.line;
    expect(rules.x.required).toBe(true);
    expect(rules.x.allowedTypes).toEqual(['temporal', 'ordinal', 'quantitative']);
    expect(rules.y.required).toBe(true);
    expect(rules.y.allowedTypes).toEqual(['quantitative']);
  });

  it('supports strokeDash as optional', () => {
    expect(getOptionalChannels('line')).toContain('strokeDash');
  });

  it('does not support shape, text, theta, radius, x2, y2', () => {
    const channels = getChannelNames('line');
    expect(channels).not.toContain('shape');
    expect(channels).not.toContain('text');
    expect(channels).not.toContain('theta');
    expect(channels).not.toContain('radius');
    expect(channels).not.toContain('x2');
    expect(channels).not.toContain('y2');
  });

  it('does not support href or order (removed dead channels)', () => {
    const channels = getChannelNames('line');
    expect(channels).not.toContain('href');
    expect(channels).not.toContain('order');
  });
});

describe('point encoding rules', () => {
  it('accepts all four field types on x and y', () => {
    const rules = MARK_ENCODING_RULES.point;
    for (const axis of ['x', 'y'] as const) {
      expect(rules[axis].required).toBe(true);
      expect(rules[axis].allowedTypes).toEqual(['quantitative', 'temporal', 'nominal', 'ordinal']);
    }
  });

  it('does not support shape (removed dead channel)', () => {
    expect(getChannelNames('point')).not.toContain('shape');
  });

  it('supports size as optional quantitative', () => {
    const rules = MARK_ENCODING_RULES.point;
    expect(rules.size.required).toBe(false);
    expect(rules.size.allowedTypes).toEqual(['quantitative']);
  });
});

describe('arc encoding rules', () => {
  it('requires theta (quantitative) and color (nominal/ordinal)', () => {
    const rules = MARK_ENCODING_RULES.arc;
    expect(rules.theta?.required).toBe(true);
    expect(rules.theta?.allowedTypes).toEqual(['quantitative']);
    expect(rules.color.required).toBe(true);
    expect(rules.color.allowedTypes).toEqual(['nominal', 'ordinal']);
  });

  it('supports y as optional deprecated alias (radius was removed)', () => {
    const optionals = getOptionalChannels('arc');
    expect(optionals).toContain('y');
    expect(getChannelNames('arc')).not.toContain('radius');
  });
});

describe('text encoding rules', () => {
  it('requires text channel', () => {
    const rules = MARK_ENCODING_RULES.text;
    expect(rules.text!.required).toBe(true);
  });

  it('has optional x and y', () => {
    const rules = MARK_ENCODING_RULES.text;
    expect(rules.x.required).toBe(false);
    expect(rules.y.required).toBe(false);
  });

  it('supports size as optional quantitative', () => {
    const rules = MARK_ENCODING_RULES.text;
    expect(rules.size.required).toBe(false);
    expect(rules.size.allowedTypes).toEqual(['quantitative']);
  });
});

describe('rule encoding rules', () => {
  it('has optional x, y, x2, y2', () => {
    const rules = MARK_ENCODING_RULES.rule;
    expect(rules.x.required).toBe(false);
    expect(rules.y.required).toBe(false);
    expect(rules.x2!.required).toBe(false);
    expect(rules.y2!.required).toBe(false);
  });

  it('supports strokeDash as optional', () => {
    expect(getOptionalChannels('rule')).toContain('strokeDash');
  });
});

describe('tick encoding rules', () => {
  it('requires x and y', () => {
    expect(getRequiredChannels('tick')).toContain('x');
    expect(getRequiredChannels('tick')).toContain('y');
  });

  it('supports opacity, tooltip, detail', () => {
    const optionals = getOptionalChannels('tick');
    expect(optionals).toContain('opacity');
    expect(optionals).toContain('tooltip');
    expect(optionals).toContain('detail');
  });
});

describe('rect encoding rules', () => {
  it('requires x and y', () => {
    expect(getRequiredChannels('rect')).toContain('x');
    expect(getRequiredChannels('rect')).toContain('y');
  });

  it('supports x2, y2, opacity', () => {
    const optionals = getOptionalChannels('rect');
    expect(optionals).toContain('x2');
    expect(optionals).toContain('y2');
    expect(optionals).toContain('opacity');
  });
});

describe('lollipop encoding rules', () => {
  it('has the same rules as circle (semantic alias), except the circle-only time channel', () => {
    const lollipopRules = MARK_ENCODING_RULES.lollipop;
    const { time: _time, ...circleRules } = MARK_ENCODING_RULES.circle;
    expect(lollipopRules).toEqual(circleRules);
  });

  it('requires x (quantitative) and y (nominal/ordinal)', () => {
    const rules = MARK_ENCODING_RULES.lollipop;
    expect(rules.x.required).toBe(true);
    expect(rules.x.allowedTypes).toEqual(['quantitative']);
    expect(rules.y.required).toBe(true);
    expect(rules.y.allowedTypes).toEqual(['nominal', 'ordinal']);
  });
});

describe('beeswarm encoding rules', () => {
  it('marks both axes optional (the compiler enforces the combination)', () => {
    const rules = MARK_ENCODING_RULES.beeswarm;
    expect(rules.x.required).toBe(false);
    expect(rules.y.required).toBe(false);
  });

  it('accepts quantitative and nominal/ordinal on both axes', () => {
    const rules = MARK_ENCODING_RULES.beeswarm;
    for (const axis of [rules.x, rules.y]) {
      expect(axis.allowedTypes).toEqual(['quantitative', 'nominal', 'ordinal']);
    }
  });

  it('supports optional size (quantitative) for sized dots', () => {
    const rules = MARK_ENCODING_RULES.beeswarm;
    expect(rules.size.required).toBe(false);
    expect(rules.size.allowedTypes).toEqual(['quantitative']);
  });
});

describe('waffle encoding rules', () => {
  it('requires a quantitative y (the share value) and a categorical color', () => {
    const rules = MARK_ENCODING_RULES.waffle;
    expect(rules.y.required).toBe(true);
    expect(rules.y.allowedTypes).toEqual(['quantitative']);
    expect(rules.color.required).toBe(true);
    expect(rules.color.allowedTypes).toEqual(['nominal', 'ordinal']);
  });

  it('accepts theta as an optional quantitative channel (arc parity)', () => {
    const rules = MARK_ENCODING_RULES.waffle;
    expect(rules.theta?.required).toBe(false);
    expect(rules.theta?.allowedTypes).toEqual(['quantitative']);
  });

  it('does not require positional x (no axes)', () => {
    const rules = MARK_ENCODING_RULES.waffle;
    expect(rules.x.required).toBe(false);
  });
});

describe('common channels across marks', () => {
  it('tooltip is optional on all mark types', () => {
    for (const type of ALL_MARK_TYPES) {
      expect(MARK_ENCODING_RULES[type].tooltip, type).toEqual({
        required: false,
        allowedTypes: [],
      });
    }
  });

  it('no mark type accepts the removed href channel', () => {
    for (const type of ALL_MARK_TYPES) {
      expect(getChannelNames(type), type).not.toContain('href');
    }
  });

  it('opacity is optional quantitative on all mark types', () => {
    for (const type of ALL_MARK_TYPES) {
      // errorbar leaves the field type open; every other mark pins quantitative.
      expect(MARK_ENCODING_RULES[type].opacity, type).toEqual({
        required: false,
        allowedTypes: type === 'errorbar' ? [] : ['quantitative'],
      });
    }
  });
});
