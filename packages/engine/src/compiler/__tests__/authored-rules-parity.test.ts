/** Compare each generated family with its published schema before semantic checks run. */
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { closedObjects } from '../../../../../scripts/verification/closed-objects.mjs';
import {
  checkBarList,
  checkChart,
  checkGraph,
  checkLayer,
  checkMap,
  checkRace,
  checkSankey,
  checkSequence,
  checkTable,
  checkTileMap,
} from '../authored';

function reference(file: string) {
  const path = new URL(`../../../../core/schema/${file}.schema.json`, import.meta.url);
  const schema = JSON.parse(readFileSync(path, 'utf8'));
  const accepts = new Ajv({ strict: false }).compile(schema);
  return { schema, accepts };
}

const viz = reference('vizspec');
const sequence = reference('sequence');

describe('one extra field on each closed configuration object', () => {
  const families = {
    ChartSpec: checkChart,
    LayerSpec: checkLayer,
    TableSpec: checkTable,
    GraphSpec: checkGraph,
    SankeySpec: checkSankey,
    TileMapSpec: checkTileMap,
    GeoMapSpec: checkMap,
    BarListSpec: checkBarList,
    RaceSpec: checkRace,
    SequenceSpec: checkSequence,
  };
  for (const [family, check] of Object.entries(families)) {
    it(`agrees with the published ${family} grammar and preserves the original pointer`, () => {
      const { schema, accepts } = family === 'SequenceSpec' ? sequence : viz;
      const cases = [...closedObjects(schema, family)];
      expect(cases.some((item) => item.path === '')).toBe(true);
      for (const { path, valid, invalid } of cases) {
        const label = `${family} ${path} ${JSON.stringify(valid)}`;
        expect(accepts(valid), label).toBe(true);
        expect(accepts(invalid), label).toBe(false);
        expect(check(valid), label).toEqual({ errors: [], unknownPaths: [] });
        const { errors } = check(invalid);
        expect(
          errors.map(({ code, path }) => ({ code, path })),
          label,
        ).toEqual([{ code: 'INVALID_VALUE', path: `${path}/bad~0~1key` }]);
      }
    });
  }
});
