/** Charts / Chart sequences. Scrub a single line chart from the year to its spring low. */
import { useVizDarkMode, useVizTheme } from '@opendata-ai/openchart-react';
import { type ChartInstance, createChart } from '@opendata-ai/openchart-vanilla';
import {
  type ChartSequenceController,
  chartSequence,
  type SequenceResult,
  type SequenceSnapshot,
} from '@opendata-ai/openchart-vanilla/sequence';
import { useLayoutEffect, useRef, useState } from 'react';
import { GalleryPage } from '../components';
import { rates, sequence } from '../data/chart-sequences';

export default { title: 'Charts' };

const companion = sequence();
const summaries: Record<string, string> = {
  base: 'All three regions, January to December 2024.',
  intro: 'All three regions, January to December 2024.',
  band: 'The shaded band marks March through June.',
  focus: 'North only. The vertical scale now runs from 41.2 to 58.8.',
  zoom: 'March to June. North reached its low of 42 in April.',
  return: 'Back to all three regions and the full year of 2024.',
};

const styles = `
  [data-chart-sequence] { margin-inline: auto; font-variant-numeric: tabular-nums; }
  .oc-gallery-main:has(> [data-chart-sequence]) { max-width: 640px; }
  .oc-gallery-header:has(+ [data-chart-sequence]) { margin-bottom: 20px; }
  [data-chart-sequence] output {
    display: block;
    min-height: 3em; margin: 0; font-weight: 550; line-height: 1.5;
  }
  [data-chart-sequence] .timeline {
    display: flex; gap: 12px; align-items: center; font-size: var(--gx-type-caption);
  }
  [data-chart-sequence] .timeline span { min-width: 13ch; text-align: right; }
  [data-chart-sequence] input {
    flex: 1; min-width: 0; margin: 0; height: 40px; accent-color: var(--gx-accent-text);
  }
  [data-chart-sequence] .actions {
    display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px;
  }
  [data-chart-sequence] button {
    background: var(--gx-surface-raised); color: inherit; font: inherit; font-size: 14px;
    padding: 8px; border: 1px solid var(--gx-border-strong);
    border-radius: var(--gx-radius-control); cursor: pointer; min-height: 40px;
  }
  [data-chart-sequence] .actions button { flex: auto; }
  [data-chart-sequence] .steps button { flex: 1 1 8em; }
  [data-chart-sequence] .transport button:first-child {
    color: var(--gx-surface-raised); background: var(--gx-accent-text);
  }
  [data-chart-sequence] button:hover, [data-chart-sequence] button[aria-current=step] {
    border-color: var(--gx-accent-text); background: var(--gx-accent-soft);
  }
  [data-chart-sequence] button[aria-current=step] { box-shadow: inset 0 -3px var(--gx-accent-text); }
  [data-chart-sequence] :is(input, button):focus-visible {
    outline: 2px solid var(--gx-accent-text); outline-offset: 2px;
  }
`;

function useChartAppearance() {
  const chart = useRef<ChartInstance | null>(null);
  const theme = useVizTheme();
  const darkMode = useVizDarkMode();
  const appearance = useRef({ theme, darkMode });
  useLayoutEffect(() => {
    appearance.current = { theme, darkMode };
    chart.current?.setTheme(appearance.current);
  }, [theme, darkMode]);
  return { chart, appearance };
}

function useRates(long: boolean, manual: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const { chart, appearance } = useChartAppearance();
  const [step, setStep] = useState('base');
  const [problem, setProblem] = useState('');

  useLayoutEffect(() => {
    const host = container.current!;
    const instance = createChart(host, rates(long), {
      ...appearance.current,
      sequence: chartSequence(manual ? { ...companion, start: 'manual' } : companion),
    });
    chart.current = instance;
    let announced: string | undefined;
    const unsubscribe = instance.sequence?.subscribe((snapshot) => {
      updateClock(host, scrub.current!, time.current!, snapshot);
      const current = snapshot.stepId ?? 'base';
      if (current === announced) return;
      const target = companion.steps.find(({ id }) => id === current);
      if (snapshot.playing && target && snapshot.timeMs < target.atMs + target.durationMs) return;
      announced = current;
      setStep(current);
    });
    setProblem(instance.sequence ? '' : 'Playback is unavailable. Showing the full chart.');
    return () => {
      unsubscribe?.();
      instance.destroy();
      chart.current = null;
    };
  }, [long, manual, chart, appearance]);

  function run(command: (player: ChartSequenceController) => SequenceResult<void>) {
    const player = chart.current?.sequence;
    if (!player) return;
    setProblem(commandMessage(command(player)));
  }
  return { container, scrub, time, step, problem, run };
}

function commandMessage(result: SequenceResult<void>) {
  if (result.ok) return '';
  const problem = result.diagnostics[0];
  return problem.code === 'motion-disabled'
    ? 'Motion is off. Choose a step or drag the timeline to explore the chart.'
    : `${problem.message} ${problem.suggestion}`;
}

// Keep frame updates out of the live region and React's render loop.
function updateClock(
  host: HTMLElement,
  scrub: HTMLInputElement,
  time: HTMLElement,
  { timeMs, durationMs, playing, stepId }: SequenceSnapshot,
) {
  host.dataset.step = stepId ?? 'base';
  host.dataset.playing = String(playing);
  host.dataset.time = String(timeMs);
  scrub.max = String(durationMs);
  scrub.value = String(timeMs);
  const seconds = (timeMs / 1000).toFixed(3);
  scrub.setAttribute('aria-valuetext', `${seconds} seconds`);
  time.textContent = `${seconds} / ${durationMs / 1000} s`;
}

type Controls = ReturnType<typeof useRates>;

function Playback({ scrub, time, run }: Controls) {
  return (
    <>
      <div className="timeline">
        <input
          aria-label="Elapsed time in milliseconds"
          ref={scrub}
          type="range"
          min="0"
          step="1"
          defaultValue="0"
          onInput={(event) => run((player) => player.seek(event.currentTarget.valueAsNumber))}
        />
        <span ref={time} />
      </div>
      <div className="actions transport">
        <button type="button" onClick={() => run((player) => player.play())}>
          Play
        </button>
        <button type="button" onClick={() => run((player) => player.pause())}>
          Pause
        </button>
        <button type="button" onClick={() => run((player) => player.replay())}>
          Replay
        </button>
        <button type="button" onClick={() => run((player) => player.showBase())}>
          Full chart
        </button>
      </div>
    </>
  );
}

function Steps({ step, run }: Controls) {
  return (
    <div className="actions steps">
      {companion.steps.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-current={step === id ? 'step' : undefined}
          onClick={() => run((player) => player.goTo(id))}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** Show the live example or start manually at a fixed test width. */
export function ChartSequences({ fixture }: { fixture?: { long: boolean; width: number } }) {
  const controls = useRates(fixture?.long ?? false, !!fixture);
  return (
    <GalleryPage
      title="Chart sequences"
      lede="Follow North’s April dip. Drag the timeline or choose a step to compare scales."
    >
      <section
        data-chart-sequence=""
        aria-label="Monthly rates by region"
        style={{ maxWidth: fixture?.width ?? 640 }}
      >
        <style>{styles}</style>
        <output aria-live="polite" aria-atomic="true">
          {controls.problem || summaries[controls.step]}
        </output>
        <div data-sequence="" ref={controls.container} style={{ height: 420 }} />
        <Playback {...controls} />
        <Steps {...controls} />
      </section>
    </GalleryPage>
  );
}
