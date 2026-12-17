import type { VizSpec } from '@opendata-ai/openchart-core';
import fixtures from '../../../../scripts/verification/inputs.json';

export function fixture<S extends object = VizSpec>(kind: string, title: string): S {
  const row = fixtures.find(
    ({ spec }) => ('type' in spec ? spec.type : 'layer' in spec ? 'layer' : 'chart') === kind,
  );
  if (!row) throw new Error(`Missing verification input for ${kind}`);
  return { ...row.spec, chrome: { ...row.spec.chrome, title }, animation: false } as S;
}
