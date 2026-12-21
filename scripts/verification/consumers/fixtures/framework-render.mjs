/**
 * Server-renders the Chart component of each framework adapter with the
 * framework's own renderer, the way an SSR app would on first request.
 * Run with the Svelte loader preloaded, since the Svelte adapter ships source components.
 */
import { compileChart, getChartRenderer } from '@opendata-ai/openchart-engine';
import { Chart as ReactChart, registerChartRenderer as registerReact } from '@opendata-ai/openchart-react';
import { Chart as SvelteChart, registerChartRenderer as registerSvelte } from '@opendata-ai/openchart-svelte';
import { Chart as VueChart, registerChartRenderer as registerVue } from '@opendata-ai/openchart-vue';
import { createElement } from 'react';
import { renderToString as renderReact } from 'react-dom/server';
import { render as renderSvelte } from 'svelte/server';
import { createSSRApp, h } from 'vue';
import { renderToString as renderVue } from 'vue/server-renderer';

const spec = {
  mark: 'bar',
  data: [{ region: 'North', value: 1 }],
  encoding: {
    x: { field: 'region', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
};

// Exercise each adapter against the same installed engine, outside request rendering.
function overridePaint(register) {
  const builtin = getChartRenderer('bar:vertical');
  const draw = () => compileChart(spec, { width: 600, height: 400 }).marks.map(mark => mark.fill);
  const dispose = register('bar:vertical', (...args) =>
    builtin(...args).map(mark => ({ ...mark, fill: '#112233' })),
  );
  let active;
  try {
    active = draw();
  } finally {
    dispose();
  }
  return { active, restored: draw() };
}

export default async function frameworkRender() {
  return {
    paint: [registerReact, registerVue, registerSvelte].map(overridePaint),
    react: renderReact(createElement(ReactChart, { spec })),
    vue: await renderVue(createSSRApp({ render: () => h(VueChart, { spec }) })),
    svelte: renderSvelte(SvelteChart, { props: { spec } }).body,
  };
}
