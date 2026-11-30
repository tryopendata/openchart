import type { AnnotationPlacementTool, ChartSpec } from '@opendata-ai/openchart-core';
import { applyEditTransaction } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createChart,
  type InteractionMode,
} from '@opendata-ai/openchart-vanilla';
import { useEffect, useRef, useState } from 'react';
import './testing.css';

export default { title: 'Testing / Selection and placement' };

const spec: ChartSpec = {
  mark: 'line',
  animation: false,
  data: ['Germany', 'France'].flatMap((country, series) =>
    [6.1, 6.0, 5.8, 5.9, 5.7, 5.6].map((rate, month) => ({
      date: `2024-${String(month + 1).padStart(2, '0')}-01`,
      country,
      rate: rate + series * 1.4,
    })),
  ),
  encoding: {
    x: { field: 'date', type: 'temporal', axis: { title: 'Month' } },
    y: { field: 'rate', type: 'quantitative', axis: { title: 'Unemployment (%)' } },
    color: { field: 'country', type: 'nominal' },
  },
  chrome: {
    title: 'Unemployment eased in the first half of 2024',
    subtitle: 'Illustrative monthly rates for Germany and France',
    source: { text: 'Eurostat', href: 'https://ec.europa.eu/eurostat' },
  },
  annotations: [
    { type: 'text', x: '2024-03-01', y: 5.8, text: 'Spring decline', responsive: 'hide' },
  ],
};

const tools: Array<{ label: string; tool: AnnotationPlacementTool }> = [
  { label: 'Text', tool: { type: 'text' } },
  { label: 'Range', tool: { type: 'range' } },
  { label: 'Line', tool: { type: 'refline' } },
];

/** Exercise selection, in-place modes, placement transactions, and compact note visibility. */
export const SelectionAndPlacement = () => {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<ChartInstance | null>(null);
  const [mode, setMode] = useState<InteractionMode>('select');
  const [tool, setTool] = useState<AnnotationPlacementTool | null>(null);
  const [events, setEvents] = useState<string[]>([]);

  useEffect(() => {
    if (!host.current) return;
    let currentSpec = spec;
    const log = (event: unknown) => setEvents((previous) => [...previous, JSON.stringify(event)]);
    const instance = createChart(host.current, currentSpec, {
      interaction: 'select',
      selectionColor: '#c04e25',
      onSelect: log,
      onDeselect: (element) => log({ deselect: element }),
      onPlacementToolChange: (next) => {
        setTool(next);
        log({ placementTool: next });
      },
      onEdit: (transaction) => {
        log(transaction);
        const result = applyEditTransaction(currentSpec, transaction);
        if (!result.ok) {
          log(result.error);
          return;
        }
        currentSpec = result.spec;
        instance.update(currentSpec);
      },
    });
    chart.current = instance;
    return () => {
      instance.destroy();
      chart.current = null;
    };
  }, []);

  function changeMode(next: InteractionMode): void {
    chart.current?.setInteraction(next);
    setMode(next);
    setTool(chart.current?.getPlacementTool() ?? null);
  }

  function armTool(next: AnnotationPlacementTool): void {
    chart.current?.setPlacementTool(tool?.type === next.type ? null : next);
    setTool(chart.current?.getPlacementTool() ?? null);
  }

  return (
    <div className="story-chart" style={{ padding: '48px 16px 16px' }}>
      <fieldset>
        <legend>Interaction mode</legend>
        {(['read', 'select', 'edit'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => changeMode(value)}
          >
            {value[0].toUpperCase() + value.slice(1)}
          </button>
        ))}
      </fieldset>
      <fieldset disabled={mode !== 'edit'}>
        <legend>Place an annotation</legend>
        {tools.map(({ label, tool: value }) => (
          <button
            key={label}
            type="button"
            aria-pressed={tool?.type === value.type}
            onClick={() => armTool(value)}
          >
            {label}
          </button>
        ))}
      </fieldset>
      <div ref={host} className="tfix-chart tfix-h-440" />
      <h2>Event log</h2>
      <pre aria-live="polite">{events.join('\n')}</pre>
    </div>
  );
};
