/** The reference sequence, with one controllable clock and repeatable viewport fixtures. */
import type { Story } from '@ladle/react';
import { createChart } from '@opendata-ai/openchart-vanilla';
import {
  type ChartSequenceController,
  chartSequence,
} from '@opendata-ai/openchart-vanilla/sequence';
import { useLayoutEffect, useRef, useState } from 'react';
import { rates, sequence } from '../data/chart-sequences';

export default { title: 'Testing / Chart sequences' };
const cues: Record<string, string> = {
  base: 'All regions · January to December',
  intro: 'Three regions · January to December',
  band: 'Spring · March through June',
  focus: 'North only · Y-axis fits 41.2 to 58.8',
  zoom: 'March through June · X-axis zooms in on April',
  return: 'All regions · Both axes return to the full year',
};

function SequenceExample() {
  const container = useRef<HTMLDivElement>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLOutputElement>(null);
  const cue = useRef<HTMLParagraphElement>(null);
  const player = useRef<ChartSequenceController | null>(null);
  const [width, setWidth] = useState(640);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const host = container.current!;
    const chart = createChart(host, rates(long), {
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
    });
    const control = chart.sequence!;
    player.current = control;
    const unsubscribe = control.subscribe(({ timeMs, stepId, playing, durationMs }) => {
      scrub.current!.max = String(durationMs);
      scrub.current!.value = String(timeMs);
      time.current!.value = `${(timeMs / 1000).toFixed(2)} s`;
      host.dataset.playing = String(playing);
      host.dataset.time = String(timeMs);
      const current = stepId ?? 'base';
      if (host.dataset.step !== current) {
        host.dataset.step = current;
        cue.current!.textContent = cues[current];
      }
    });
    return () => {
      unsubscribe();
      chart.destroy();
      player.current = null;
    };
  }, [long]);
  return (
    <section
      aria-label="Monthly rates"
      style={{
        width,
        maxWidth: '100%',
        margin: '56px auto 24px',
        fontFamily: 'system-ui',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <h2>Monthly rates by region</h2>
      <p ref={cue} style={{ minHeight: '3em' }} aria-live="polite" />
      <div
        data-sequence=""
        className="oc-root"
        ref={container}
        style={{ width: '100%', height: 420 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          aria-label="Elapsed time in milliseconds"
          ref={scrub}
          type="range"
          min="0"
          max="10900"
          step="1"
          defaultValue="0"
          style={{ flex: 1 }}
          onInput={(event) => player.current?.seek(event.currentTarget.valueAsNumber)}
        />
        <output aria-live="off" ref={time} style={{ minWidth: '5em' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBlock: 12 }}>
        <button type="button" onClick={() => player.current?.play()}>
          Play
        </button>
        <button type="button" onClick={() => player.current?.pause()}>
          Pause
        </button>
        <button type="button" onClick={() => player.current?.replay()}>
          Replay
        </button>
        <button type="button" onClick={() => player.current?.showBase()}>
          Full chart
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {sequence().steps.map(({ id, name }) => (
          <button key={id} type="button" onClick={() => player.current?.goTo(id)}>
            {name}
          </button>
        ))}
      </div>
      <fieldset style={{ display: 'flex', gap: 16, marginTop: 28 }}>
        <legend>Test data</legend>
        <label>
          <input type="checkbox" checked={long} onChange={(e) => setLong(e.target.checked)} />
          Long form
        </label>
        <label>
          <input
            type="checkbox"
            checked={width === 320}
            onChange={(e) => setWidth(e.target.checked ? 320 : 640)}
          />
          320 px
        </label>
      </fieldset>
    </section>
  );
}
export const Rates: Story = () => <SequenceExample />;
