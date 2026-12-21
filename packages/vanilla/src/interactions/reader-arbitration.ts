/** Coordinate exclusive reader ownership with the mounted chart's navigation. */
import type { ChartInput, GeoMapSpec, LayerInput } from '@opendata-ai/openchart-core';
/** Private instance bridge. No global selection state or DOM interception. */
export type ReaderHostEvent = {
  kind: 'layout' | 'editing' | 'gesture-start' | 'gesture-end' | 'camera' | 'destroy';
};
/** Interaction state supplied by the mount throughout a reader lease. */
export interface ReaderInteractionHost {
  suspendNavigation(): () => void;
  isEditing(): boolean;
  /** Sequence views allow inspection only while settled. */
  sequenceMode?(): 'moving' | 'settled' | undefined;
  /** The mount may detach edited caller rows without accepting a new data revision. */
  acceptedCopy?<T extends object>(value: T): T | undefined;
  getSpec?(): ChartInput | LayerInput | GeoMapSpec;
  subscribe(listener: (event: ReaderHostEvent) => void): () => void;
}
interface Registration {
  host: ReaderInteractionHost;
  owner?: object;
  restore?: () => void;
  dead: boolean;
}
const hosts = new WeakMap<object, Registration>();
/** Register a mount until its navigation and subscriptions are released. */
export function registerReaderHost(instance: object, host: ReaderInteractionHost): () => void {
  const registration: Registration = { host, dead: false };
  hosts.set(instance, registration);
  return () => {
    if (registration.dead) return;
    registration.dead = true;
    registration.restore?.();
    registration.restore = undefined;
    if (hosts.get(instance) === registration) hosts.delete(instance);
  };
}
/** Check the current sequence even when a different reader owns navigation. */
export function readerSequenceMode(instance: object) {
  return hosts.get(instance)?.host.sequenceMode?.();
}

/** Suspend ordinary navigation until the reader releases ownership, including during motion. */
export function acquireReaderHost(instance: object, owner: object) {
  const registration = hosts.get(instance);
  if (!registration || registration.dead || registration.owner) return null;
  registration.owner = owner;
  if (!registration.host.isEditing()) registration.restore = registration.host.suspendNavigation();
  let released = false;
  return {
    get active() {
      return (
        !released &&
        !registration.dead &&
        !registration.host.isEditing() &&
        registration.host.sequenceMode?.() !== 'moving'
      );
    },
    getSpec: () => registration.host.getSpec?.(),
    acceptedCopy: <T extends object>(value: T) => registration.host.acceptedCopy?.(value),
    subscribe: registration.host.subscribe,
    release() {
      if (released) return;
      released = true;
      if (registration.owner === owner) {
        registration.owner = undefined;
        registration.restore?.();
        registration.restore = undefined;
      }
    },
  };
}
/** Controls that retain their own keyboard and pointer gestures. */
export const READER_CONTROLS =
  'a,button,input,textarea,select,summary,[contenteditable],[role=button],.oc-annotations,.oc-annotations-under,.oc-selection-overlay,.oc-anchor-handle,.oc-connector-handle';
/** Check the gesture target and its ancestors for a dedicated control. */
export function readerEventExcluded(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(READER_CONTROLS);
}
