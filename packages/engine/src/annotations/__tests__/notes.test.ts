import type { MeasureTextFn, TextAnnotation } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { annotationNoteCapacity, annotationNoteLineCount, wrapAnnotationNotes } from '../notes';

const measureChrome: MeasureTextFn = (text, size, _weight, _family, variant) => ({
  width: Array.from(text).reduce(
    (width, char) => width + (variant === 'normal' && char === '1' ? 2 : /\d/u.test(char) ? 9 : 5),
    0,
  ),
  height: size,
});

it('keeps a numeric note on one line when its proportional figures fit', () => {
  const theme = resolveTheme();
  const note = { index: 1, text: '-11 -11' };
  const [result] = wrapAnnotationNotes(
    [note],
    38 + 2 * theme.spacing.padding,
    theme,
    measureChrome,
  );
  expect(result.lines).toEqual(['1. -11 -11']);
});

it('reserves enough lines for the widest proportional note number', () => {
  const theme = resolveTheme();
  const annotations: TextAnnotation[] = Array.from({ length: 8 }, (_, x) => ({
    type: 'text',
    x,
    y: 1,
    text: '-11 -11',
  }));
  const width = 38 + 2 * theme.spacing.padding;
  // A note numbered 1 fits. Number 8 is wider and wraps each note in the reserve.
  expect(annotationNoteCapacity(annotations, width, theme, measureChrome)).toBe(16);
});

it('bounds note wrapping across numbering changes with proportional digits', () => {
  const theme = resolveTheme();
  const measureText: MeasureTextFn = (text) => ({
    width: [...text].reduce(
      (width, character) => width + (character === '8' ? 15 : character === '1' ? 1 : 5),
      0,
    ),
  });
  const annotations: TextAnnotation[] = Array.from({ length: 12 }, (_, index) => ({
    type: 'text',
    x: index,
    y: index,
    text: `Callout ${index}`,
    subtitle: 'Some explanatory context that may wrap',
  }));
  for (const width of [100, 150, 390]) {
    const capacity = annotationNoteCapacity(annotations, width, theme, measureText);
    for (let rotation = 0; rotation < annotations.length; rotation++) {
      const notes = annotations.map((annotation, index) => ({
        index: ((index + rotation) % annotations.length) + 1,
        text: `${annotation.text}. ${annotation.subtitle}`,
      }));
      expect(
        annotationNoteLineCount(wrapAnnotationNotes(notes, width, theme, measureText)),
      ).toBeLessThanOrEqual(capacity);
    }
  }
});
