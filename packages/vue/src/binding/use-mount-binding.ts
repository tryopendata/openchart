/**
 * Drives one vanilla mount from a Vue component or composable through the shared vanilla
 * binding, which decides between update, restyle and recreation.
 *
 * The first sync runs once the component is mounted. Later syncs come from one post-flush
 * watcher, so the mount samples host styles after Vue has patched the DOM. A rejected draft
 * throws into Vue's error handling (`app.config.errorHandler` or `onErrorCaptured`) while
 * the accepted view stays. Nothing runs during server rendering.
 */
import {
  type BindableInstance,
  type CallbackRecord,
  createMountBinding,
  type MountAction,
  type MountBinding,
  type MountBindingInput,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { onMounted, onUnmounted, type Ref, type ShallowRef, shallowRef, watch } from 'vue';

export interface MountSyncOptions<I, S, U, T, C> {
  /** The element the family mounts into. Nothing syncs while it is null. */
  container: Ref<HTMLElement | null>;
  /** Reads the current input. Every reactive value it reads schedules a sync. */
  read: () => MountBindingInput<S, U, T, C>;
  /**
   * Also track edits made in place inside the input. Components use it for reactive spec
   * props; composables leave it off so a shallow ref keeps its own notification semantics.
   */
  deep: boolean;
  /**
   * Runs after every sync attempt with the live instance, including a rejected one, which
   * reports `undefined` as its action. Reader and subscription upkeep goes here.
   */
  afterSync?: (instance: I | undefined, action: MountAction | undefined) => void;
  /** Runs at unmount before the instance is destroyed. */
  beforeDispose?: () => void;
}

export interface MountSync<I, S, U, T, C> {
  /** The binding, for its accepted snapshot. */
  binding: MountBinding<I, S, U, T, C>;
  /** The live instance; undefined before mount, after unmount and during server rendering. */
  instance: ShallowRef<I | undefined>;
}

/**
 * Binds a mount family to the calling component's lifecycle.
 *
 * @throws The family's error when the first mount fails, and the binding's error when a
 * later draft is rejected. Both reach Vue's error handling from the hook that ran the sync.
 */
export function useMountBinding<
  I extends BindableInstance<S, U>,
  S,
  U,
  T,
  C extends CallbackRecord,
>(family: MountFamily<I, S, U, T, C>, options: MountSyncOptions<I, S, U, T, C>) {
  const binding = createMountBinding<I, S, U, T, C>(family);
  const instance = shallowRef<I>();
  let mounted = false;

  function sync(input: MountBindingInput<S, U, T, C>) {
    if (!mounted || !options.container.value) return;
    let action: MountAction | undefined;
    try {
      action = binding.sync(input);
    } finally {
      instance.value = binding.instance;
      options.afterSync?.(binding.instance, action);
    }
  }

  onMounted(() => {
    mounted = true;
    sync(options.read());
  });
  watch(options.read, sync, { deep: options.deep, flush: 'post' });
  onUnmounted(() => {
    mounted = false;
    options.beforeDispose?.();
    binding.dispose();
    instance.value = undefined;
  });

  return { binding, instance } satisfies MountSync<I, S, U, T, C>;
}

/**
 * The container a family creates into. The binding only syncs while it is attached.
 *
 * @throws {Error} When called before the component mounted its root element.
 */
export function mountTarget(container: Ref<HTMLElement | null>): HTMLElement {
  const element = container.value;
  if (!element) throw new Error('[openchart] The component root is not mounted yet.');
  return element;
}
