<!-- A Svelte publisher changing inputs on an already mounted chart. -->
<script>
  import { Chart, VizThemeProvider } from '@opendata-ai/openchart-svelte';

  let { initial } = $props();
  let current = $state.raw(initial);
  export function apply(next) {
    current = next;
  }
</script>

<VizThemeProvider theme={current.provider}>
  <Chart {...current.props} />
</VizThemeProvider>
