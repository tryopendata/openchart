/** The same document in React. Vue and Svelte take the same `spec` prop. */

import { isChartSpec, isLayerSpec } from '@opendata-ai/openchart-core';
import { Chart } from '@opendata-ai/openchart-react';
import { useMemo } from 'react';
import type { CustomMarks } from './expand';
import { expandCustomMark } from './expand';

/** Draw a chart document, or list what its author has to fix. */
export function CustomMarkChart({ document, marks }: { document: unknown; marks: CustomMarks }) {
  const { spec, errors } = useMemo(() => expandCustomMark(document, marks), [document, marks]);
  if (!spec) {
    return (
      <ul>
        {errors.map(({ path, message }) => (
          <li key={path + message}>{`${path}: ${message}`}</li>
        ))}
      </ul>
    );
  }
  if (!isChartSpec(spec) && !isLayerSpec(spec)) return <p>This document is not a chart.</p>;
  return <Chart spec={spec} />;
}
