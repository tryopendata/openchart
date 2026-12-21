/** Public types of the adapter mount binding; see mount-binding.ts for the behavior. */
import type { AppearanceOptions } from '../theme/appearance';
import type { StableCallback } from './callbacks';
import type { BindingCues } from './cues';

// A private preflight for mounts whose companion can decline a structural change
// without throwing. The initial mount still decides its own fallback.
export const checkReplacement = /* @__PURE__ */ Symbol('check replacement');
export interface ReplacementCheck<S, U, T> {
  [checkReplacement]?(draft: AcceptedMount<S, U, T>): boolean;
}

/** Options the binding sends with an update: controlled cues, revision and appearance. */
export type MountUpdate<U> = Partial<U> & {
  appearance?: AppearanceOptions;
  revision?: string | number;
};

/** The instance methods the binding drives. Every vanilla mount provides them. */
export interface BindableInstance<S, U> {
  /** False reports a declined companion through its existing diagnostic channel. */
  update(spec: S, options?: MountUpdate<U>): unknown;
  setTheme(appearance: AppearanceOptions): void;
  destroy(): void;
  /** True once the entrance played, so a recreated instance can skip it. */
  hasEntered?(): boolean;
  /** Graph instances expose the same state as a property. */
  readonly entrancePlayed?: boolean;
}

/** What an adapter passes on every render. Plain data is compared by content. */
export interface MountBindingInput<S, U, T, C> {
  spec: S;
  /** Explicit appearance. Replaced as a whole: omitted fields clear. */
  appearance?: AppearanceOptions;
  /** Creation-only options. Any change recreates the instance. */
  structure?: T;
  revision?: string | number;
  cues?: BindingCues<U>;
  callbacks?: Partial<C>;
}

/** Everything a family needs to create an instance that shows the accepted state. */
export interface MountCreation<S, U, T, C> {
  spec: S;
  appearance: AppearanceOptions;
  structure: T | undefined;
  revision: string | number | undefined;
  cues: Partial<U>;
  /** The previous instance had played its entrance; don't play it again. */
  suppressEntrance: boolean;
  /** A stable wrapper that calls the latest callback supplied for `key`. */
  callback<K extends keyof C>(key: K): StableCallback<NonNullable<C[K]>>;
}

/** Family-specific operations. The binding calls nothing else. */
export interface MountFamily<I, S, U, T, C> {
  /** @throws Whatever the mount throws for an unusable spec; the binding rethrows it. */
  create(mount: MountCreation<S, U, T, C>): I;
  /** Structural check run before any teardown. Throw the family's spec error to reject. */
  validate?(spec: S): void;
  /** Read a structural key, such as graph dimensions, from a possibly invalid draft. */
  structureOf?(spec: S): unknown;
  /** Teardown. Defaults to `instance.destroy()`. */
  destroy?(instance: I): void;
}

/** What `sync` did. `keep` means the live instance already showed the input. */
export type MountAction = 'create' | 'recreate' | 'update' | 'restyle' | 'keep';

/** The state the live instance last accepted. Snapshots, never the caller's objects. */
export interface AcceptedMount<S, U, T> {
  readonly spec: S;
  readonly appearance: AppearanceOptions;
  readonly structure: T | undefined;
  readonly revision: string | number | undefined;
  readonly cues: BindingCues<U>;
}

export interface MountBinding<I, S, U, T, C> {
  /**
   * Brings the instance in line with `input` using the smallest action.
   * @throws The mount's or validator's error when the input is rejected. The accepted
   * state stays, and an unchanged rejected draft is not replayed on later syncs.
   */
  sync(input: MountBindingInput<S, U, T, C>): MountAction;
  /**
   * Apply an imperative edit to the accepted view until the spec prop changes.
   * Before mounting or after disposal this does nothing.
   * @throws The family's error when the edit is rejected.
   */
  replaceSpec(spec: S): MountAction;
  readonly instance: I | undefined;
  readonly accepted: AcceptedMount<S, U, T> | undefined;
  /** A stable wrapper that calls the latest callback supplied for `key`. */
  callback<K extends keyof C>(key: K): StableCallback<NonNullable<C[K]>>;
  /** Destroys the instance and forgets all state. A later sync creates afresh. */
  dispose(): void;
}
