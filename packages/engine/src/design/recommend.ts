/** Suggest chart compositions from an explicit question and named data columns. */
import type {
  ChartSpec,
  CompositionRecommendation,
  DataRow,
  DesignQuestion,
} from '@opendata-ai/openchart-core';
import { readUtcDate } from '../transforms/utc-date';

/** The data column to use for each supplied role. */
export interface RecommendationRoles {
  measure?: string;
  category?: string;
  time?: string;
  secondMeasure?: string;
  series?: string;
}

/** Suggested figures, or the inputs needed before a figure can be proposed. */
export interface RecommendationResult {
  recommendations: CompositionRecommendation[];
  missingRoles: string[];
  explanation?: string;
}

const required: Record<DesignQuestion, Array<keyof RecommendationRoles>> = {
  comparison: ['measure', 'category'],
  change: ['measure', 'time'],
  distribution: ['measure'],
  composition: ['measure', 'category'],
  geography: ['measure', 'category'],
  relationships: ['measure', 'secondMeasure'],
};

function isRecord(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasRows(data: DataRow[]): boolean {
  if (!Array.isArray(data) || !data.length) return false;
  for (const row of data) if (!isRecord(row)) return false;
  return true;
}

function isLabel(value: unknown): boolean {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Number.isFinite(value) ||
    (value instanceof Date && Number.isFinite(value.getTime()))
  );
}

function isRole(key: string): key is keyof RecommendationRoles {
  return ['measure', 'category', 'series', 'time', 'secondMeasure'].includes(key);
}

function missingFields(
  data: DataRow[],
  question: DesignQuestion,
  roles: RecommendationRoles,
): string[] {
  const requested = new Set([...required[question], ...Object.keys(roles)]);
  return [...requested].filter((role) => {
    if (!isRole(role)) return true;
    const field = roles[role];
    if (typeof field !== 'string' || !field.trim()) return true;
    const label = role === 'category' || role === 'series';
    return data.some((row) => !Object.hasOwn(row, field) || (label && !isLabel(row[field])));
  });
}

/**
 * Suggest figures only when every row supplies the named fields.
 * Use null for gaps in a measure with other numeric observations.
 */
export function recommendCompositions(
  data: DataRow[],
  question: DesignQuestion,
  roles: RecommendationRoles,
): RecommendationResult {
  if (typeof question !== 'string' || !Object.hasOwn(required, question))
    return {
      recommendations: [],
      missingRoles: ['question'],
      explanation: `Choose a question from ${Object.keys(required).join(', ')}.`,
    };
  if (!hasRows(data))
    return {
      recommendations: [],
      missingRoles: ['data'],
      explanation: 'Add observations before choosing a composition.',
    };
  const fields = isRecord(roles) ? { ...roles } : {};
  const missingRoles = missingFields(data, question, fields);
  if (missingRoles.length) return { recommendations: [], missingRoles };
  const invalid = invalidValues(data, fields);
  if (invalid) return invalid;
  if (question === 'geography')
    return {
      recommendations: [],
      missingRoles: ['geographic features and join key'],
      explanation: 'Choose a geography and explicit join before creating a map.',
    };
  return suggestFigures(data, question, fields);
}

function invalidValues(
  data: DataRow[],
  roles: RecommendationRoles,
): RecommendationResult | undefined {
  for (const field of [roles.measure, roles.secondMeasure]) {
    if (!field) continue;
    const present = data.map((row) => row[field]).filter((value) => value != null);
    if (
      !present.length ||
      present.some((value) => typeof value !== 'number' || !Number.isFinite(value))
    )
      return {
        recommendations: [],
        missingRoles: ['numeric measure'],
        explanation: `Correct the type or values of “${field}” in Data before using it as a measure.`,
      };
  }
  // The temporal scale accepts Date objects and date strings, not epoch milliseconds.
  const time = roles.time;
  if (time && data.some((row) => typeof row[time] === 'number' || !readUtcDate(row[time]))) {
    return {
      recommendations: [],
      missingRoles: ['valid date'],
      explanation: 'Correct missing or invalid dates before connecting observations.',
    };
  }
}

function suggestFigures(
  data: DataRow[],
  question: DesignQuestion,
  roles: RecommendationRoles,
): RecommendationResult {
  if (question === 'change') {
    const keys = data.map((row) =>
      JSON.stringify([roles.series ? row[roles.series] : null, row[roles.time!]]),
    );
    if (new Set(keys).size !== keys.length)
      return {
        recommendations: [],
        missingRoles: ['unique date per series'],
        explanation: 'Repeated dates need a series field or an explicit aggregation decision.',
      };
  }
  const measure = { field: roles.measure!, type: 'quantitative' as const };
  const category = { field: roles.category!, type: 'nominal' as const, sort: null };
  const recommendations: CompositionRecommendation[] = [];
  const add = (id: string, title: string, reason: string, tradeoff: string, spec: ChartSpec) =>
    recommendations.push({ id, title, reason, tradeoff, spec });
  if (question === 'comparison' || question === 'composition') {
    const seen = new Set(data.map((row) => row[roles.category!]));
    if (seen.size !== data.length)
      return {
        recommendations: [],
        missingRoles: ['aggregation or a unique category'],
        explanation: 'Repeated categories need an explicit grouping or aggregation decision.',
      };
    add(
      'bars',
      'Compare on a shared baseline',
      'Position and length make differences easy to judge.',
      'Long category lists need more vertical space. Input order is preserved.',
      { mark: 'bar', data, encoding: { x: measure, y: category } },
    );
    add(
      'dots',
      'A quieter dot comparison',
      'Points emphasize positions without a wall of filled bars.',
      'Small differences may need direct value labels.',
      { mark: 'point', data, encoding: { x: measure, y: category } },
    );
    if (
      question === 'composition' &&
      data.every(
        (row) => typeof row[roles.measure!] === 'number' && Number(row[roles.measure!]) >= 0,
      ) &&
      data.some((row) => Number(row[roles.measure!]) > 0) &&
      data.length <= 6
    ) {
      add(
        'shares',
        'Show parts of a whole',
        'A donut makes the whole explicit when categories form a complete partition.',
        'Only use this if the categories are mutually exclusive parts of the same total; bars are more precise.',
        {
          mark: { type: 'arc', innerRadius: 0.65 },
          data,
          encoding: { theta: measure, color: category },
        },
      );
    }
  } else if (question === 'change') {
    const encoding = {
      x: { field: roles.time!, type: 'temporal' as const },
      y: measure,
      ...(roles.series ? { color: { field: roles.series, type: 'nominal' as const } } : {}),
    };
    add(
      'trend',
      'Trace change over time',
      'Connected observations make direction and reversals visible.',
      'Connections assume comparable measurements across dates; missing observations need explanation.',
      { mark: 'line', data, encoding },
    );
    if (roles.series)
      add(
        'small-multiples',
        'Give every series its own space',
        'Shared scales reduce crowding and retain comparison.',
        'Requires more height than an overlaid chart.',
        {
          mark: 'line',
          data,
          encoding: { ...encoding, facet: { field: roles.series, type: 'nominal' } },
        },
      );
  } else if (question === 'distribution') {
    add(
      'distribution',
      'Show the distribution',
      'A histogram reveals spread, skew, and concentrations.',
      'Bin boundaries affect appearance. Review them before drawing conclusions.',
      { mark: 'histogram', data, encoding: { x: measure } },
    );
  } else {
    add(
      'relationship',
      'Inspect the relationship',
      'A scatterplot exposes clusters and unusual observations.',
      'Association does not establish causation; dense data may overlap.',
      {
        mark: 'point',
        data,
        encoding: { x: measure, y: { field: roles.secondMeasure!, type: 'quantitative' } },
      },
    );
  }
  return { recommendations: recommendations.slice(0, 3), missingRoles: [] };
}
