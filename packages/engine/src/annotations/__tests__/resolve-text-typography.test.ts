/** Text-annotation resolver: subtitles, typography and multi-line alignment. */

import { describe, expect, it } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import {
  DARK_MUTED_TEXT_FILL,
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_ANNOTATION_FONT_WEIGHT,
  DEFAULT_LINE_HEIGHT,
  FALLBACK_FONT_FAMILY,
  LIGHT_MUTED_TEXT_FILL,
  SUBTITLE_FONT_SIZE_RATIO,
  SUBTITLE_FONT_WEIGHT,
  SUBTITLE_GAP,
} from '../constants';
import { heuristicMeasure as annotationMeasureForTest, heuristicMeasure } from '../geometry';
import { chartArea, fullStrategy, makeSpec } from './annotations.test-support';

describe('text annotation: subtitle', () => {
  it('does not populate subtitle when not specified', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'No subtitle' }]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].subtitle).toBeUndefined();
  });

  it('populates subtitle with muted styling and smaller font (light mode)', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Primary',
        subtitle: 'Methodology note',
      },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const sub = annotations[0].subtitle;
    expect(sub).toBeDefined();
    expect(sub!.text).toBe('Methodology note');
    expect(sub!.style.fill).toBe(LIGHT_MUTED_TEXT_FILL);
    expect(sub!.style.fontSize).toBe(
      Math.round(DEFAULT_ANNOTATION_FONT_SIZE * SUBTITLE_FONT_SIZE_RATIO),
    );
  });

  it('populates subtitle with dark-mode muted color when isDark', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Primary', subtitle: 'Note' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: true,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].subtitle!.style.fill).toBe(DARK_MUTED_TEXT_FILL);
  });

  it('positions subtitle directly below single-line primary text', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'One line', subtitle: 'sub' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const label = annotations[0].label!;
    const sub = annotations[0].subtitle!;
    const fontSize = label.style.fontSize ?? DEFAULT_ANNOTATION_FONT_SIZE;
    const expectedY = label.y + fontSize * DEFAULT_LINE_HEIGHT * 1 + SUBTITLE_GAP;
    expect(sub.y).toBeCloseTo(expectedY);
    expect(sub.x).toBe(label.x);
  });

  it('positions subtitle below all primary lines when text contains newlines', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Line one\nLine two\nLine three',
        subtitle: 'after multi-line',
      },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const label = annotations[0].label!;
    const sub = annotations[0].subtitle!;
    const fontSize = label.style.fontSize ?? DEFAULT_ANNOTATION_FONT_SIZE;
    const expectedY = label.y + fontSize * DEFAULT_LINE_HEIGHT * 3 + SUBTITLE_GAP;
    expect(sub.y).toBeCloseTo(expectedY);
  });

  it('subtitle font size scales with custom primary fontSize', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Big',
        fontSize: 20,
        subtitle: 'small',
      },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].subtitle!.style.fontSize).toBe(Math.round(20 * SUBTITLE_FONT_SIZE_RATIO));
  });
});

describe('text annotation: dot + subtitle co-resolution', () => {
  it('both fields resolve simultaneously without interfering', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Big moment',
        subtitle: 'Adjusted for inflation',
        dot: true,
        offset: { dx: 60, dy: -60 },
      },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const resolved = annotations[0];
    const px = scales.x!.scale(new Date('2020-01-01')) as number;
    const py = scales.y!.scale(20) as number;

    expect(resolved.dot).toBeDefined();
    expect(resolved.subtitle).toBeDefined();
    expect(resolved.dot!.x).toBeCloseTo(px, 5);
    expect(resolved.dot!.y).toBeCloseTo(py, 5);
    expect(resolved.label!.connector).toBeDefined();
  });

  // The connector must clear the subtitle too, not just the primary line. The
  // subtitle is often the wider of the two.
  it('connector origin clears the subtitle when the subtitle is the wider line', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Short',
        subtitle: 'A considerably longer subtitle line than the primary',
        // Label sits below-left of the point, so the connector exits up/right
        // and would cross the subtitle if bounds ignored it.
        offset: { dx: 0, dy: 90 },
      },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const ann = annotations[0];
    const connector = ann.label!.connector!;
    const bounds = ann.bounds!;

    // The origin must sit outside the full (label ∪ subtitle) block.
    const insideX = connector.from.x >= bounds.x && connector.from.x <= bounds.x + bounds.width;
    const insideY = connector.from.y >= bounds.y && connector.from.y <= bounds.y + bounds.height;
    expect(insideX && insideY).toBe(false);
  });
});

describe('text annotation: typography', () => {
  it('defaults to the regular annotation font size and weight', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Plain' }]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    const style = annotations[0].label!.style;
    expect(style.fontSize).toBe(DEFAULT_ANNOTATION_FONT_SIZE);
    expect(style.fontWeight).toBe(DEFAULT_ANNOTATION_FONT_WEIGHT);
  });

  // Lede rule: a subtitle turns the primary line into a lede, so it goes bold.
  it('keeps primary text regular when a subtitle is present', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Feb. 25', subtitle: '2015 maximum' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].label!.style.fontWeight).toBe(400);
    // The subtitle never inherits it.
    expect(annotations[0].subtitle!.style.fontWeight).toBe(SUBTITLE_FONT_WEIGHT);
  });

  it('an explicit fontWeight wins over the lede rule', () => {
    const spec = makeSpec([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'Feb. 25',
        subtitle: '2015 maximum',
        fontWeight: 500,
      },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].label!.style.fontWeight).toBe(500);
  });

  it('threads the theme font family into text, range, and refline labels', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Callout' },
      { type: 'range', x: ['2019-01-01', '2020-01-01'], label: 'Band' },
      { type: 'refline', y: 25, label: 'Target' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales,
      chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: 600, height: 360 },
      measure: heuristicMeasure,
      fontFamily: 'Georgia, serif',
    });

    expect(annotations).toHaveLength(3);
    for (const ann of annotations) {
      expect(ann.label!.style.fontFamily).toBe('Georgia, serif');
    }
  });

  it('falls back to the default font stack when no theme font is threaded', () => {
    const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Callout' }]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].label!.style.fontFamily).toBe(FALLBACK_FONT_FAMILY);
  });
});

describe('text annotation: alignment', () => {
  // Text blocks are never centered: they align on the edge facing the point.
  it('left-aligns multi-line text instead of centering it', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'First line\nSecond line' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].label!.style.textAnchor).toBe('start');
  });

  it('right-aligns the block when it sits to the left of the point', () => {
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'First line\nSecond line', anchor: 'left' },
    ]);
    const scales = computeScales(spec, chartArea, spec.data);
    const annotations = computeAnnotations(spec, {
      scales: scales,
      chartArea: chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
      measure: annotationMeasureForTest,
    });

    expect(annotations[0].label!.style.textAnchor).toBe('end');
  });
});
