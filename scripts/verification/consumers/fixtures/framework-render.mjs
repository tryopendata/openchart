/**
 * Server-renders the Chart component of each framework adapter with the
 * framework's own renderer, the way an SSR app would on first request.
 * Run with the Svelte loader preloaded, since the Svelte adapter ships source components.
 */
import { Chart as ReactChart } from '@opendata-ai/openchart-react';
import { Chart as SvelteChart } from '@opendata-ai/openchart-svelte';
import { Chart as VueChart } from '@opendata-ai/openchart-vue';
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

export default async function frameworkRender() {
  return {
    react: renderReact(createElement(ReactChart, { spec })),
    vue: await renderVue(createSSRApp({ render: () => h(VueChart, { spec }) })),
    svelte: renderSvelte(SvelteChart, { props: { spec } }).body,
  };
}
