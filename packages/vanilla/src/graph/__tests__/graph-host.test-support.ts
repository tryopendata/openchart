/** The host every graph mount suite draws into. */
import { createContainer } from '../../__test-fixtures__/dom';

/**
 * An 800 by 600 host attached to the document. happy-dom has no layout engine, so the measured
 * box is supplied here for the graph's fit and viewport math.
 */
export function makeContainer(): HTMLElement {
  return createContainer(800, 600);
}
