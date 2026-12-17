import type { ChartSpec } from '@opendata-ai/openchart-core';
import { cleanup, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartStory, type ChartStoryHandle } from '../ChartStory';
import { VizThemeProvider } from '../ThemeContext';

const baseSpec: ChartSpec = {
  mark: 'line',
  data: [
    { year: '2008', value: 10, country: 'US' },
    { year: '2012', value: 40, country: 'US' },
    { year: '2016', value: 25, country: 'US' },
  ],
  encoding: {
    x: { field: 'year', type: 'ordinal' },
    y: { field: 'value', type: 'quantitative' },
  },
  chrome: { title: 'Base' },
};

const steps = [
  {},
  { spec: { chrome: { title: 'One' } } },
  { spec: { chrome: { subtitle: 'Two' } } },
];
const narrative = [<p key="a">Intro</p>, <p key="b">Middle</p>, <p key="c">End</p>];

describe('ChartStory', () => {
  afterEach(cleanup);

  it('renders the sticky chart panel and one block per step', async () => {
    const { container } = render(
      <ChartStory spec={baseSpec} steps={steps} narrative={narrative} />,
    );

    await waitFor(() => {
      expect(container.querySelector('svg')).not.toBeNull();
    });

    // The chart mounts and a title renders (self-driving scroll may advance
    // the step in a headless layout; the block count is the stable assertion).
    expect(container.querySelector('.oc-title')).not.toBeNull();
    // One narrative block per step.
    expect(container.querySelectorAll('[data-oc-story-step]')).toHaveLength(3);
  });

  it('drives the story from the controlled step prop', async () => {
    const { container, rerender } = render(
      <ChartStory spec={baseSpec} steps={steps} narrative={narrative} step={0} />,
    );

    await waitFor(() => {
      expect(container.querySelector('svg')).not.toBeNull();
    });

    rerender(<ChartStory spec={baseSpec} steps={steps} narrative={narrative} step={2} />);

    await waitFor(() => {
      expect(container.querySelector('.oc-title')?.textContent).toBe('One');
      expect(container.querySelector('.oc-subtitle')?.textContent).toBe('Two');
    });
  });

  it('exposes goTo and the underlying instance through the ref', async () => {
    const ref = createRef<ChartStoryHandle>();
    const { container } = render(
      <ChartStory ref={ref} spec={baseSpec} steps={steps} narrative={narrative} />,
    );

    await waitFor(() => {
      expect(container.querySelector('svg')).not.toBeNull();
    });

    const instance = ref.current!.instance!;
    expect(instance.totalSteps).toBe(3);

    ref.current!.goTo(1);
    expect(container.querySelector('.oc-title')?.textContent).toBe('One');
    expect(container.querySelector('.oc-subtitle')).toBeNull();
    expect(instance.currentStep).toBe(1);

    // The handle's instance is the live story: driving it moves what the reader sees.
    instance.goTo(2);
    expect(container.querySelector('.oc-subtitle')?.textContent).toBe('Two');
    expect(ref.current!.instance).toBe(instance);
  });

  it('tears down the story instance on unmount', async () => {
    const ref = createRef<ChartStoryHandle>();
    const { container, unmount } = render(
      <ChartStory ref={ref} spec={baseSpec} steps={steps} narrative={narrative} />,
    );

    await waitFor(() => {
      expect(container.querySelector('svg')).not.toBeNull();
    });

    unmount();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('composes the provider theme under its own theme, leaf by leaf', async () => {
    const { container } = render(
      <VizThemeProvider theme={{ colors: { text: '#123456' }, fonts: { sizes: { title: 31 } } }}>
        <ChartStory
          spec={baseSpec}
          steps={steps}
          narrative={narrative}
          mountOptions={{ theme: { colors: { text: '#654321' } } }}
        />
      </VizThemeProvider>,
    );

    await waitFor(() => expect(container.querySelector('.oc-title')).not.toBeNull());
    expect((container.querySelector('.oc-title') as HTMLElement).style.fontSize).toBe('31px');
    const html = container.innerHTML.toLowerCase();
    expect(html).toContain('#654321');
    expect(html).not.toContain('#123456');
  });

  it.each([
    [undefined, true],
    ['off' as const, false],
  ])('takes the provider dark mode unless its own is %s', async (own, dark) => {
    const { container } = render(
      <VizThemeProvider theme={undefined} darkMode="force">
        <ChartStory
          spec={baseSpec}
          steps={steps}
          narrative={narrative}
          mountOptions={{ darkMode: own }}
        />
      </VizThemeProvider>,
    );

    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());
    expect(container.querySelector('.oc-dark') !== null).toBe(dark);
  });
});
