/** `inspectSpec` reports the channels, mark and transforms that `compileChart` draws from. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { compileChart } from '../../compile';
import { inspectSpec } from '../inspect';
import type {
  InspectedChart,
  InspectedNode,
  InspectedOrigin,
  InspectOptions,
} from '../inspect-types';
import type { PreparedChart } from '../prepare';
import { DOCUMENTS } from './inspect.test-support';

const prepared = vi.hoisted((): PreparedChart[] => []);

// The real preparation runs. This only keeps what it hands to layout, leaf by leaf.
vi.mock('../prepare', async (load) => {
  const actual = await load<typeof import('../prepare')>();
  return {
    ...actual,
    prepareCheckedChart: (...args: Parameters<typeof actual.prepareCheckedChart>) => {
      const result = actual.prepareCheckedChart(...args);
      prepared.push(result);
      return result;
    },
  };
});

beforeEach(() => {
  prepared.length = 0;
});

function inspected(document: unknown, options?: InspectOptions) {
  const result = inspectSpec(document, options);
  expect(result.errors).toEqual([]);
  return result.root as InspectedNode;
}

function charts(node: InspectedNode): InspectedChart[] {
  return node.kind === 'chart' ? [node] : node.children.flatMap(charts);
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function definitions(chart: InspectedChart) {
  return {
    breakpoint: chart.breakpoint,
    rows: chart.data.count,
    mark: chart.mark.definition,
    channels: Object.fromEntries(
      Object.entries(chart.channels).map(([name, channel]) => [name, channel?.definition]),
    ),
    transforms: chart.transforms.map(({ definition }) => definition),
  };
}

function compiled({ breakpoint, chartSpec, expandedSpec }: PreparedChart) {
  return plain({
    breakpoint,
    rows: (expandedSpec.data as unknown[]).length,
    mark: chartSpec.markDef,
    channels: expandedSpec.encoding,
    transforms: expandedSpec.transform ?? [],
  });
}

/** The value a pointer names, or a failure when the document has nothing there. */
function read(document: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((value, token) => {
      expect(Object.hasOwn(value as object, token), `${pointer} is authored`).toBe(true);
      return (value as Record<string, unknown>)[token];
    }, document);
}

function checkOrigins(document: unknown, chart: InspectedChart) {
  for (const { definition, origins } of [chart.mark, ...Object.values(chart.channels)]) {
    for (const [path, origin] of Object.entries(origins)) {
      const { pointer, derived, inputs } = origin as InspectedOrigin;
      for (const input of inputs ?? []) read(document, input);
      const source = read(document, pointer);
      // A mark written as a string is its own type.
      if (!derived) expect(plain(source), pointer).toEqual(read(definition, path));
    }
  }
  for (const { definition, pointer, derived } of chart.transforms) {
    const source = read(document, pointer);
    if (!derived) expect(source, pointer).toEqual(definition);
  }
  for (const { pointer } of chart.fields) read(document, pointer);
  expect(read(document, chart.data.pointer)).toHaveLength(chart.data.count);
}

describe('inspected documents match the compiled chart', () => {
  for (const [name, document] of Object.entries(DOCUMENTS)) {
    it.each([360, 560, 900])(`${name} at %ipx`, (width) => {
      const leaves = charts(inspected(document, { width }));
      compileChart(document, { width, height: 420, onWarn: () => {} });
      expect(leaves.map(definitions)).toEqual(prepared.slice(0, leaves.length).map(compiled));
      for (const leaf of leaves) checkOrigins(document, leaf);
    });

    it(`${name} without a size matches a compile with no overrides`, () => {
      const leaves = charts(inspected(document));
      const base = JSON.parse(JSON.stringify(document), (key, value) =>
        key === 'overrides' ? undefined : value,
      );
      compileChart(base, { width: 900, height: 420, onWarn: () => {} });
      expect(leaves.map((leaf) => ({ ...definitions(leaf), breakpoint: undefined }))).toEqual(
        prepared
          .slice(0, leaves.length)
          .map((leaf) => ({ ...compiled(leaf), breakpoint: undefined })),
      );
      for (const leaf of leaves) checkOrigins(document, leaf);
    });
  }
});
