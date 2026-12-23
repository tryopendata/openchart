import { createGeoMap } from '@opendata-ai/openchart-vanilla';

export function mount(host, spec) {
  return createGeoMap(host, spec, { autoResize: false });
}
