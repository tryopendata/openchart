/**
 * One synchronization effect per mounted figure. The vanilla binding decides between update,
 * restyle and recreation and keeps the accepted inputs; this hook supplies the container,
 * teardown and React's error channel.
 */
import {
  type AcceptedMount,
  type BindableInstance,
  type CallbackRecord,
  captureMountDraft,
  createMountBinding,
  type MountAction,
  type MountBinding,
  type MountBindingInput,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type RefObject, useEffect, useRef } from 'react';
import { isInvalidSpec, reportInvalidSpec } from './invalid-spec';

/** What a component needs from its bound mount. Stable for the component's lifetime. */
export interface BoundMount<I, S> {
  /** Attach to the element the mount renders into. */
  containerRef: RefObject<HTMLDivElement | null>;
  /** The live instance, read at call time so handles follow a recreation. */
  instance(): I | null;
  /** The spec the live instance accepted, never a rejected draft. */
  acceptedSpec(): S | undefined;
  /**
   * Applies a spec from an imperative handle through the binding, so a later restyle or
   * recreation starts from what the reader sees. It holds while the render's own spec keeps
   * its content; a changed spec prop replaces it. Does nothing before the first mount.
   *
   * @throws The binding's error for a rejected spec; the accepted view stays.
   */
  replaceSpec(spec: S): void;
}

/** Options around the shared synchronization. */
export interface BoundMountOptions<I> {
  /** Receives a rejected spec instead of the error boundary. Read from the current render. */
  onInvalidSpec?: (error: Error) => void;
  /**
   * Runs in the same effect after the binding changed the live instance, including a
   * recreation on the accepted spec before a rejection is reported.
   */
  onSync?: (action: Exclude<MountAction, 'keep'>, instance: I) => void;
}

/**
 * Binds one vanilla mount to the current render's inputs.
 *
 * `familyFor` runs once per container; read changing non-binding props through refs.
 */
export function useBoundMount<I extends BindableInstance<S, U>, S, U, T, C extends CallbackRecord>(
  familyFor: (container: HTMLElement) => MountFamily<I, S, U, T, C>,
  input: MountBindingInput<S, U, T, C>,
  options: BoundMountOptions<I> = {},
): BoundMount<I, S> {
  const bound = useRef<{ container: HTMLElement; binding: MountBinding<I, S, U, T, C> } | null>(
    null,
  );
  const hooks = useRef(options);
  const initialRejection = useRef<ReturnType<typeof captureMountDraft> | null>(null);
  hooks.current = options;
  const mount = useRef<BoundMount<I, S> | null>(null);
  mount.current ??= {
    containerRef: { current: null },
    instance: () => bound.current?.binding.instance ?? null,
    acceptedSpec: () =>
      (bound.current?.binding.accepted as AcceptedMount<S, U, T> | undefined)?.spec,
    replaceSpec(spec) {
      const binding = bound.current?.binding;
      if (!binding) return;
      const action = binding.replaceSpec(spec);
      if (action !== 'keep' && binding.instance) hooks.current.onSync?.(action, binding.instance);
    },
  };
  const { containerRef } = mount.current;

  // Every commit: the binding compares by content, so an equivalent render keeps the instance.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (bound.current?.container !== container) {
      bound.current?.binding.dispose();
      bound.current = { container, binding: createMountBinding(familyFor(container)) };
    }
    const { binding } = bound.current;
    // A state-setting error handler renders again before there is a view to update.
    if (options.onInvalidSpec && initialRejection.current?.matchesSpec(input.spec)) return;
    initialRejection.current = null;
    const previous = binding.instance;
    let action: MountAction = 'keep';
    let rejected = false;
    let rejection: unknown;
    try {
      action = binding.sync(input);
    } catch (error) {
      rejected = true;
      rejection = error;
      // A structural change can recreate on the accepted spec before the draft's error.
      if (binding.instance && binding.instance !== previous) action = 'recreate';
    }
    if (action !== 'keep' && binding.instance) options.onSync?.(action, binding.instance);
    if (rejected) {
      if (!binding.accepted && options.onInvalidSpec && isInvalidSpec(rejection))
        initialRejection.current = captureMountDraft(input.spec, input.appearance ?? {});
      reportInvalidSpec(rejection, options.onInvalidSpec);
    }
  });

  useEffect(() => () => bound.current?.binding.dispose(), []);

  return mount.current;
}
