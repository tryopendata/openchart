/**
 * Subscribes a mount to publisher changes in its owning document.
 *
 * Signals: class, `style` and `data-*` attribute changes on the host and each ancestor up to
 * the root element (or shadow root), and the OS color scheme while the client's accepted mode
 * is `'auto'`. Changes the subscription can't see need an explicit refresh by the mount: CSSOM
 * edits, stylesheets loading, selectors that match on anything else, changes above a shadow
 * boundary and media queries other than the color scheme.
 *
 * Reparenting has no signal. The next sample, whether the mount's own followed by `rebind()`
 * or one the queue takes, retargets the ancestor chain. When the host moves to another
 * document, `rebind()` moves the subscription to that document's registry; until then it
 * keeps listening in the old one.
 */

import type { HostClient, HostSubscription } from './contract';
import { type DocumentRegistry, registryFor } from './observers/document-registry';
import type { Registration } from './observers/registration';

/**
 * Observe publisher signals for one mount and release them when the mount retires.
 *
 * Nothing is sampled or committed on subscribe. Changes are batched per document and delivered
 * on the owning window's next animation frame.
 *
 * @throws Whatever `client.mode()` throws, from the call itself or from `rebind()`; the
 *   subscription's state is unchanged when it does.
 */
export function subscribeHostTheme(host: HTMLElement, client: HostClient): HostSubscription {
  const registration: Registration = {
    host,
    client,
    generation: 0,
    live: true,
    automatic: client.mode() === 'auto',
  };
  let registry: DocumentRegistry | undefined = registryFor(host.ownerDocument);
  registry?.join(registration);

  return {
    rebind() {
      if (!registration.live) return;
      const automatic = client.mode() === 'auto';
      registration.generation++;
      registration.automatic = automatic;
      const current = registryFor(host.ownerDocument);
      if (current === registry) {
        registry?.rebind(registration);
        return;
      }
      registry?.leave(registration);
      registry = current;
      registry?.join(registration);
    },
    dispose() {
      if (!registration.live) return;
      registration.live = false;
      registry?.leave(registration);
      registry = undefined;
    },
  };
}
