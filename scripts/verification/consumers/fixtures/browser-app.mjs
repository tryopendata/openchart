/** Client entry of a publisher using the installed adapters and the optional WebGL renderer. */
import { Chart as ReactChart, VizThemeProvider as ReactProvider } from '@opendata-ai/openchart-react';
import { Chart as VueChart, VizThemeProvider as VueProvider } from '@opendata-ai/openchart-vue';
import { createGraph3D } from '@opendata-ai/openchart-vanilla/graph-3d';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { mount, unmount } from 'svelte';
import { createApp, h, shallowRef } from 'vue';
import Publisher from './Publisher.svelte';

const issues = { react: [], vue: [], svelte: [] };
const theme = (fontSize) => (fontSize === undefined ? undefined : { chrome: { title: { fontSize } } });

function input(name, spec, provider, component) {
  return {
    provider: theme(provider),
    props: {
      spec,
      theme: theme(component),
      onDiagnostic: ({ path }) => issues[name].push(path),
    },
  };
}

const root = createRoot(document.querySelector('#react'));
const state = shallowRef();
const app = createApp({
  render() {
    return h(
      VueProvider,
      { theme: state.value.provider },
      {
        default: () => h(VueChart, state.value.props),
      },
    );
  },
});
let svelte;
let graph;

/** Use genuine reactive updates in all three frameworks, including removal of a provider. */
export function render(spec, provider, component) {
  const react = input('react', spec, provider, component);
  root.render(
    createElement(ReactProvider, { theme: react.provider }, createElement(ReactChart, react.props)),
  );
  const first = !state.value;
  state.value = input('vue', spec, provider, component);
  if (first) app.mount('#vue');
  const next = input('svelte', spec, provider, component);
  if (first)
    svelte = mount(Publisher, { target: document.querySelector('#svelte'), props: { initial: next } });
  else svelte.apply(next);
}

/** Collect the actual painted text, its computed size and the diagnostic paths for this step. */
export function read() {
  return Object.keys(issues).map((id) => {
    const title = document.querySelector('#' + id + ' .oc-title');
    return [id, title?.textContent, title && getComputedStyle(title).fontSize, issues[id].splice(0)];
  });
}

/** Instantiate the renderer from its registration entry, including real optional peers. */
export function network(spec) {
  graph = createGraph3D(document.querySelector('#network'), spec, { autoResize: false });
}

/** A publisher refresh must preserve both the user's chosen node and their view. */
export function recolor(id) {
  graph.selectNode(id, { fly: false });
  const before = graph.getCamera();
  const host = document.querySelector('#network');
  host.style.setProperty('--oc-title-size', '31px');
  graph.refreshTheme();
  return {
    before,
    after: graph.getCamera(),
    selection: graph.getSelectedNodes(),
    size: getComputedStyle(host.querySelector('.oc-title')).fontSize,
    webgl: [...host.querySelectorAll('canvas')].some((canvas) => !!canvas.getContext('webgl2')),
  };
}

/** Release browser listeners and unmount the four independent roots. */
export async function dispose() {
  root.unmount();
  app.unmount();
  await unmount(svelte);
  graph.destroy();
}
