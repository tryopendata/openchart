/** Repeatable data and viewport variants of the gallery's chart sequence. */
import type { Story } from '@ladle/react';
import { useState } from 'react';
import { ChartSequences } from '../gallery/chart-sequences.stories';

export default { title: 'Testing / Chart sequences' };

/** Wait for explicit navigation so playback and direct seeks can be compared. */
export const Rates: Story = () => {
  const [width, setWidth] = useState(640);
  const [long, setLong] = useState(false);
  return (
    <>
      <fieldset style={{ display: 'flex', gap: 16, margin: '48px auto 0', maxWidth: 640 }}>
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
      <ChartSequences fixture={{ long, width }} />
    </>
  );
};
