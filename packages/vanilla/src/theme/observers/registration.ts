/** The state a document registry keeps for one mount's subscription. */

import type { HostClient } from '../contract';

/**
 * One mount's place in a document registry. `generation` advances on every rebind so a
 * sample read before a synchronous commit is never delivered after it; `live` turns false
 * on dispose and stays false.
 */
export interface Registration {
  readonly host: HTMLElement;
  readonly client: HostClient;
  generation: number;
  live: boolean;
  /** Whether the client's accepted mode follows the OS color scheme. */
  automatic: boolean;
}
