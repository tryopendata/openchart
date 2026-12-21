/** Every installed framework entry must see the same engine instance. */
import * as engine from '@opendata-ai/openchart-engine';
import * as react from '@opendata-ai/openchart-react';
import * as svelte from '@opendata-ai/openchart-svelte';
import * as vue from '@opendata-ai/openchart-vue';

export default function rendererContract() {
  const spec = {
    mark: 'bar',
    data: [
      { name: 'A', v: 1 },
      { name: 'B', v: 3 },
      { name: 'C', v: 4 },
    ],
    encoding: { x: { field: 'v' }, y: { field: 'name' } },
  };
  const draw = () =>
    engine
      .compileChart(spec, { width: 640, height: 400, onWarn() {} })
      .marks.map((mark) => mark.aria.label);
  const builtin = engine.getChartRenderer('bar');
  const painted =
    (name) =>
    (...args) =>
      builtin(...args).map((mark) => ({ ...mark, aria: { label: name } }));
  const first = react.registerChartRenderer('bar', painted('older'));
  const second = vue.registerChartRenderer('bar', painted('newer'));
  const newer = draw();
  first();
  const survived = draw();
  svelte.clearRenderers();
  const restored = draw();
  const third = svelte.registerChartRenderer('bar', painted('current'));
  second();
  const current = draw();
  third();
  return [newer, survived, restored, current, draw()];
}
