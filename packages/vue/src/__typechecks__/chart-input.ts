/** Vue named props, render functions and refs accept the same authored documents. */
import { h, shallowRef } from 'vue';
import { Chart, type ChartProps, useChart, Visualization } from '../index';

/** Check wrapped rows and a nested child with inherited channels. */
export function useAuthoredChart() {
  const props = {
    spec: {
      mark: 'line',
      data: { values: [{ x: 1, y: 2 }] },
      encoding: { x: { field: 'x' }, y: { field: 'y' } },
    },
    highlight: ['A'] as const,
    onMarkClick: (event) => event.datum.x,
  } satisfies ChartProps;
  useChart(shallowRef(props.spec));
  const layer = {
    data: props.spec.data,
    encoding: props.spec.encoding,
    layer: [{ layer: [{ mark: 'point' }] }],
  } satisfies ChartProps['spec'];
  return [
    h(Chart, props),
    h(Visualization, { spec: layer }),
    h(Chart, {
      spec: layer,
      onMarkClick: (event) => event.datum.x,
      onHighlightChange: (values) => values.map((value) => value.toUpperCase()),
    }),
  ];
}
