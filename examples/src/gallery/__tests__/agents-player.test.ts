/**
 * Characterization tests for the agent replay player (AgentReplay, Conversation,
 * SpecPane). They pin rendered structure, text, the still/reduced-motion
 * output, keyboard-reachable controls, and the props the story uses, so the
 * player can move onto a shared implementation without changing behavior.
 * The stage renders the real `Visualization`, so each case reads the chart the
 * reader would see: its accessible name, subtitle and callout.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentReplay } from '../agents/AgentReplay';
import { buildTimeline } from '../agents/replay';
import { chatAnalyst, dashboardBuilder } from '../agents/scenarios';

function setReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  }));
}

/** Whether the player counts as scrolled into view; the playback gate only runs while it is. */
let inView = false;

class FakeObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    this.cb(
      [{ isIntersecting: inView, target: el, intersectionRatio: inView ? 1 : 0 }] as never,
      this as never,
    );
  }
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => {
  inView = false;
  setReducedMotion(false);
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const chatTimeline = buildTimeline(chatAnalyst);

/** Every chat turn renders the same title and data, so the chart's accessible name is shared. */
const CHAT_CHART =
  'Bar chart showing Solar Added More Capacity in 2023 Than Wind and Hydro Combined across 5 categories with 3 series (Solar, Wind, Hydro) (15 data points)';
const GROUPED_SUBTITLE = 'Global renewable capacity additions by source, 2019-2023 (GW)';
const STACKED_SUBTITLE =
  'Global renewable capacity additions by source, 2019-2023 (GW), stacked to show the total';
const CALLOUT = 'Record 477 GW added, solar up 56% on 2022';

/** The single-chart stage: the chart or its placeholder. */
function stage(container: HTMLElement): HTMLElement {
  const slot = container.querySelector<HTMLElement>('.oca-viz');
  if (!slot) throw new Error('The player rendered no chart stage');
  return slot;
}

/** Each SVG text element as one line, with wrapped tspans rejoined by a space. */
function chartLines(slot: HTMLElement): string[] {
  return [...slot.querySelectorAll('svg text')].map((text) => {
    const spans = [...text.querySelectorAll('tspan')];
    return spans.length
      ? spans.map((span) => span.textContent).join(' ')
      : (text.textContent ?? '');
  });
}

describe('final render (visual-baseline mode)', () => {
  it('shows the finished chat session with no playback controls', () => {
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single', final: true }),
    );

    expect(
      screen.getByText(/Scripted replay · validation, diffs, and rendering run live/),
    ).toBeTruthy();
    // Still mode: no Play/Pause/Replay and no speed toggle; turn jumps and Next stay.
    expect(screen.queryByRole('button', { name: /^(Play|Pause|Replay)$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Playback speed/ })).toBeNull();
    const turns = within(screen.getByRole('group', { name: 'Jump to turn' })).getAllByRole(
      'button',
    );
    expect(turns.map((b) => b.textContent)).toEqual(['1', '2', '3']);
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);

    // All three user turns, the rejected spec and the repaired one are visible.
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    for (const turn of chatAnalyst.turns) expect(within(convo).getByText(turn.user)).toBeTruthy();
    expect(within(convo).getByText(/validateSpec rejected it · nothing rendered/)).toBeTruthy();
    expect(
      within(convo).getByText(
        'The previous chart stays on screen. The error goes back to the model.',
      ),
    ).toBeTruthy();
    expect(within(convo).getByText(/repairing from validator feedback/)).toBeTruthy();
    expect(within(convo).getAllByText(/validateSpec passed · rendered with 15 rows/).length).toBe(
      3,
    );

    // The stage renders the last valid chart (the stacked callout turn).
    const slot = stage(container);
    expect(within(slot).getByRole('img', { name: CHAT_CHART })).toBeTruthy();
    expect(chartLines(slot)).toEqual(expect.arrayContaining([STACKED_SUBTITLE, CALLOUT]));
    expect(chartLines(slot)).not.toContain(GROUPED_SUBTITLE);

    // The spec pane shows only what the callout turn added.
    expect(screen.getByText('What changed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Full spec' })).toBeTruthy();
    expect(screen.getByText('+ data: 15 rows, attached by the host')).toBeTruthy();
    const diff = [...container.querySelectorAll('pre.oca-pane-body > span')].map(
      (line) => line.textContent,
    );
    expect(diff).toEqual([
      '  ⋯ 19 unchanged lines',
      '       "type": "nominal"',
      '     }',
      '−  }',
      '+  },',
      '+  "annotations": [',
      '+    {',
      '+      "type": "text",',
      '+      "x": "2023",',
      '+      "y": 477,',
      '+      "text": "Record 477 GW added,\\nsolar up 56% on 2022",',
      '+      "anchor": "left",',
      '+      "offset": {',
      '+        "dx": -14,',
      '+        "dy": -4',
      '+      }',
      '+    }',
      '+  ]',
      ' }',
    ]);
  });

  it('shows all four dashboard panels in the dashboard layout', () => {
    const { container } = render(
      createElement(AgentReplay, { scenario: dashboardBuilder, layout: 'dashboard', final: true }),
    );
    expect(container.querySelector('.oca-player.oca-layout-dashboard')).toBeTruthy();
    const dashboard = container.querySelector<HTMLElement>('.oca-dash-wrap');
    if (!dashboard) throw new Error('The dashboard layout rendered no dashboard');
    const panels = within(dashboard);
    expect(
      panels.getByRole('img', {
        name: 'Area chart showing Recurring Revenue Has Nearly Tripled in Two Years from 2024 to 2025 (24 data points)',
      }),
    ).toBeTruthy();
    expect(
      panels.getByRole('img', {
        name: 'Bar chart across 6 categories with 4 series (Organic, Paid, Referral, Partner) (24 data points)',
      }),
    ).toBeTruthy();
    expect(panels.getByText('Signups by channel')).toBeTruthy();
    expect(
      panels.getByRole('img', { name: 'Bar list showing 7 items ranked by sessions' }),
    ).toBeTruthy();
    expect(panels.getByRole('grid', { name: 'Table: Largest accounts' })).toBeTruthy();
    expect(panels.queryByText('Waiting for a spec…')).toBeNull();
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(within(convo).getByText('MRR has nearly tripled', { exact: false })).toBeTruthy();
  });

  it('marks the last turn as current', () => {
    render(createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single', final: true }));
    const turns = within(screen.getByRole('group', { name: 'Jump to turn' })).getAllByRole(
      'button',
    );
    expect(turns.map((b) => b.getAttribute('aria-current'))).toEqual([null, null, 'step']);
  });
});

describe('reduced motion', () => {
  it('starts on the finished first turn, with no motion controls', () => {
    setReducedMotion(true);
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }),
    );
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(within(convo).getByText(chatAnalyst.turns[0].user)).toBeTruthy();
    expect(within(convo).queryByText(chatAnalyst.turns[1].user)).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Play|Pause|Replay)$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Playback speed/ })).toBeNull();
    const slot = stage(container);
    expect(within(slot).getByRole('img', { name: CHAT_CHART })).toBeTruthy();
    expect(chartLines(slot)).toContain(GROUPED_SUBTITLE);
    expect(chartLines(slot)).not.toContain(CALLOUT);
  });

  it('jumps to the finished state of the chosen turn', () => {
    setReducedMotion(true);
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(within(convo).getByText(chatAnalyst.turns[1].user)).toBeTruthy();
    expect(within(convo).queryByText(chatAnalyst.turns[2].user)).toBeNull();
    expect(within(convo).getByText(/validateSpec rejected it/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '2' }).getAttribute('aria-current')).toBe('step');
    // The repaired stacked chart, not the rejected attempt and not the later callout.
    const lines = chartLines(stage(container));
    expect(lines).toContain(STACKED_SUBTITLE);
    expect(lines).not.toContain(CALLOUT);
  });
});

describe('playback controls', () => {
  // Intentional library behavior: the session autoplays when it scrolls into
  // view and only runs while it is in view (the old player kept going once
  // started, even offscreen).
  it('sits at the start, not playing, until it scrolls into view', () => {
    vi.useFakeTimers();
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }),
    );
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(within(convo).getByText(chatAnalyst.turns[0].user)).toBeTruthy();
    expect(within(convo).queryByText(chatAnalyst.turns[1].user)).toBeNull();
    expect(screen.getByText("The agent's spec streams here.")).toBeTruthy();
    expect(stage(container).textContent).toBe('The chart renders here once the spec validates.');
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    // Controls still read as the start: nothing is current and Next is available.
    expect(screen.getByRole('button', { name: '3' }).getAttribute('aria-current')).toBeNull();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('autoplays from the start once in view, pauses, and toggles speed', () => {
    vi.useFakeTimers();
    inView = true;
    render(createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }));
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(within(convo).getByText(chatAnalyst.turns[0].user)).toBeTruthy();
    expect(within(convo).queryByText(chatAnalyst.turns[1].user)).toBeNull();
    expect(screen.getByText("The agent's spec streams here.")).toBeTruthy();

    const speed = screen.getByRole('button', { name: 'Playback speed 1x' });
    expect(speed.textContent).toBe('1x');
    fireEvent.click(speed);
    expect(screen.getByRole('button', { name: 'Playback speed 2x' }).textContent).toBe('2x');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(within(convo).getByText(chatAnalyst.turns[0].user)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('plays to the end, then offers Replay and disables Next', () => {
    vi.useFakeTimers();
    inView = true;
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }),
    );
    // Ticks cap each step at 250ms of session time, so walk the clock in small hops.
    const hops = Math.ceil(chatTimeline.total / 250) + 20;
    for (let i = 0; i < hops; i++) {
      act(() => {
        vi.advanceTimersByTime(250);
      });
    }
    expect(screen.getByRole('button', { name: 'Replay' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: '3' }).getAttribute('aria-current')).toBe('step');
    // Playback drew the same finished chart the still render shows.
    const slot = stage(container);
    expect(within(slot).getByRole('img', { name: CHAT_CHART })).toBeTruthy();
    expect(chartLines(slot)).toEqual(expect.arrayContaining([STACKED_SUBTITLE, CALLOUT]));
  });

  it('Replay restarts the finished session from the first turn', () => {
    vi.useFakeTimers();
    inView = true;
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }),
    );
    const hops = Math.ceil(chatTimeline.total / 250) + 20;
    for (let i = 0; i < hops; i++) {
      act(() => {
        vi.advanceTimersByTime(250);
      });
    }
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(within(convo).getByText(chatAnalyst.turns[2].user)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(within(convo).getByText(chatAnalyst.turns[0].user)).toBeTruthy();
    expect(within(convo).queryByText(chatAnalyst.turns[1].user)).toBeNull();
    expect(screen.getByText("The agent's spec streams here.")).toBeTruthy();
    expect(stage(container).textContent).toBe('The chart renders here once the spec validates.');
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('turn buttons jump to the start of that turn and start playing', () => {
    vi.useFakeTimers();
    inView = true;
    render(createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }));
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    const convo = screen.getByRole('region', { name: 'Agent transcript' });
    expect(within(convo).getByText(chatAnalyst.turns[2].user)).toBeTruthy();
    expect(screen.getByRole('button', { name: '3' }).getAttribute('aria-current')).toBe('step');
  });

  it('Next from the start moves to turn 2', () => {
    vi.useFakeTimers();
    render(createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: '2' }).getAttribute('aria-current')).toBe('step');
  });
});

describe('transcript and keyboard', () => {
  it('makes the transcript and spec pane focusable scroll regions', () => {
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single', final: true }),
    );
    expect(screen.getByRole('region', { name: 'Agent transcript' }).getAttribute('tabindex')).toBe(
      '0',
    );
    expect(container.querySelector('pre.oca-pane-body')?.getAttribute('tabindex')).toBe('0');
  });

  it('announces finished beats through a polite live region and keeps streaming silent', () => {
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single', final: true }),
    );
    const live = container.querySelector('.oca-sr-only[aria-live="polite"]');
    expect(live?.textContent).toBe(
      'Added a callout on 2023, the largest single-year jump: solar went from 222 GW to 346 GW.',
    );
  });

  it('uses real buttons for every control, so Enter and Space work natively', () => {
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single', final: true }),
    );
    const controls = container.querySelectorAll('.oca-toolbar .oca-turn, .oca-toolbar .oca-btn');
    expect(controls.length).toBe(4);
    for (const el of controls) {
      expect(el.tagName).toBe('BUTTON');
      expect(el.getAttribute('type')).toBe('button');
    }
  });

  it('toggles the spec pane between diff and full spec', () => {
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single', final: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Full spec' }));
    expect(screen.getByText('Spec')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show diff' })).toBeTruthy();
    const body = container.querySelector('pre.oca-pane-body')?.textContent ?? '';
    expect(JSON.parse(body)).toEqual({
      chrome: {
        title: 'Solar Added More Capacity in 2023 Than Wind and Hydro Combined',
        subtitle: STACKED_SUBTITLE,
        source: 'Source: International Energy Agency',
      },
      mark: 'bar',
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'capacity', type: 'quantitative', stack: 'zero' },
        color: { field: 'type', type: 'nominal' },
      },
      annotations: [
        {
          type: 'text',
          x: '2023',
          y: 477,
          text: 'Record 477 GW added,\nsolar up 56% on 2022',
          anchor: 'left',
          offset: { dx: -14, dy: -4 },
        },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show diff' }));
    expect(screen.getByText('What changed')).toBeTruthy();
  });
});

describe('stage updates in place', () => {
  it('keeps the drawn chart when the player re-renders around an unchanged spec', () => {
    const props = { scenario: chatAnalyst, layout: 'single', final: true } as const;
    const { container, rerender } = render(createElement(AgentReplay, props));
    const slot = stage(container);
    const drawn = within(slot).getByRole('img', { name: CHAT_CHART });
    rerender(createElement(AgentReplay, { ...props }));
    expect(within(slot).getByRole('img', { name: CHAT_CHART })).toBe(drawn);
  });

  it('updates the mounted chart when a different turn is selected', () => {
    setReducedMotion(true);
    const { container } = render(
      createElement(AgentReplay, { scenario: chatAnalyst, layout: 'single' }),
    );
    const slot = stage(container);
    const host = slot.firstElementChild;
    expect(chartLines(slot)).toContain(GROUPED_SUBTITLE);
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(slot.firstElementChild).toBe(host);
    const lines = chartLines(slot);
    expect(lines).toEqual(expect.arrayContaining([STACKED_SUBTITLE, CALLOUT]));
    expect(lines).not.toContain(GROUPED_SUBTITLE);
  });
});
