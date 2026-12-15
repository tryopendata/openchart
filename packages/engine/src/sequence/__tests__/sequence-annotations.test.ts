import { expect, it } from 'vitest';
import { resolveSequenceAnnotations } from '../annotations';
import { context, north, sequence, value, zoom } from './rates';

it('resolves the note against the selected April observation after folding', () => {
  const notes = value(
    resolveSequenceAnnotations(context(), north(), zoom, sequence().annotations!, [{ ref: 'low' }]),
  );
  expect(notes.map((n) => (n.type === 'text' ? [n.id, n.x, n.y, n.text] : n))).toEqual([
    ['low', '2024-04-01', 42, 'April low'],
  ]);
});
