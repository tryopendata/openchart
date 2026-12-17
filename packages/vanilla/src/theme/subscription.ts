import type { HostClient, HostSubscription } from './contract';

/** Observe publisher signals for one mount and release them when the mount retires. */
export function subscribeHostTheme(host: HTMLElement, client: HostClient): HostSubscription {
  let active = true;
  const view = host.ownerDocument.defaultView;
  const onChange = () => {
    if (active) client.commit(client.sample());
  };
  const observer = view?.MutationObserver && new view.MutationObserver(onChange);
  function rebind() {
    observer?.disconnect();
    if (active && host.parentElement) observer?.observe(host.parentElement, { attributes: true });
  }
  rebind();
  return {
    rebind,
    dispose() {
      active = false;
      observer?.disconnect();
    },
  };
}
