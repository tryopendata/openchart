/**
 * One update, restyle or recreate decision for framework adapters.
 *
 * Adapters keep reactivity, refs and cleanup, mounts keep family state and rendering,
 * and this binding owns the accepted snapshot between them: which spec, appearance,
 * structure, revision and controlled options the live instance shows. It imports no
 * renderer, so a table adapter never pulls in chart code.
 */

import { sameMountAppearance, snapshotAppearance, snapshotDraft } from './binding/appearance';
import { type CallbackRecord, createLatestCallbacks } from './binding/callbacks';
import { cuesChanged, cuesForCreation, cuesForUpdate, releaseCues } from './binding/cues';
import { samePlainData } from './binding/plain-data';
import type {
  AcceptedMount,
  BindableInstance,
  MountAction,
  MountBinding,
  MountBindingInput,
  MountFamily,
  MountUpdate,
} from './binding/types';
import { checkReplacement, type ReplacementCheck } from './binding/types';
import type { AppearanceOptions } from './theme/appearance';

export type { CallbackRecord, StableCallback } from './binding/callbacks';
export type { BindingCues } from './binding/cues';
export { samePlainData } from './binding/plain-data';
export type {
  AcceptedMount,
  BindableInstance,
  MountAction,
  MountBinding,
  MountBindingInput,
  MountCreation,
  MountFamily,
  MountUpdate,
} from './binding/types';

type Draft<S, U, T> = AcceptedMount<S, U, T>;
type Held<S, U> = Omit<AcceptedMount<S, U, unknown>, 'structure'>;
type Content = 'same' | 'held' | 'changed';
type Rejection = { error: unknown } | undefined;

/**
 * Creates the reconciliation for one adapter-owned mount.
 *
 * Generics: instance, spec, controlled cues, structure options, callbacks. Name them
 * explicitly; `m.spec` can't be inferred from the `create` you are writing.
 *
 * @example
 * const binding = createMountBinding<ChartInstance, ChartSpec, { highlight?: string[] | null },
 *   { renderer?: 'svg' | 'canvas' }, { onMarkClick?: (event: MarkEvent) => void }>({
 *   validate: familyValidator, // throws the family's INVALID_SPEC error
 *   create: (m) => createChart(container, m.spec, { ...m.appearance, ...m.structure,
 *     onMarkClick: m.callback('onMarkClick') }),
 * });
 * binding.sync({ spec, appearance: { theme, darkMode }, structure: { renderer },
 *   cues: { highlight }, callbacks: { onMarkClick } });
 * binding.dispose(); // on unmount
 */
export function createMountBinding<
  I extends BindableInstance<S, U>,
  S,
  U = object,
  T = undefined,
  C extends CallbackRecord = CallbackRecord,
>(family: MountFamily<I, S, U, T, C>): MountBinding<I, S, U, T, C> {
  let instance: (I & ReplacementCheck<S, U, T>) | undefined;
  let accepted: Draft<S, U, T> | undefined;
  let held: Held<S, U> | undefined;
  let failedReplacement: Draft<S, U, T> | undefined;
  let replacedProp: { spec: S } | undefined;
  let entered = false;
  const callbacks = createLatestCallbacks<C>();

  const hold = ({ spec, revision, cues, appearance }: Draft<S, U, T>) => {
    held = snapshotDraft({ spec, revision, cues, appearance });
  };

  function matchesDraft(draft: Draft<S, U, T>, previous: Held<S, U>) {
    return (
      samePlainData(draft.spec, previous.spec) &&
      draft.revision === previous.revision &&
      !cuesChanged(draft.cues, previous.cues) &&
      !cuesChanged(previous.cues, draft.cues)
    );
  }

  function classify(draft: Draft<S, U, T>): Content {
    if (!accepted) return 'changed';
    const differs =
      !samePlainData(draft.spec, accepted.spec) ||
      draft.revision !== accepted.revision ||
      cuesChanged(draft.cues, accepted.cues);
    if (!differs) return 'same';
    return held && matchesDraft(draft, held) ? 'held' : 'changed';
  }

  /** A validation failure as a value, so recreation can still go ahead on the accepted spec. */
  function rejection(spec: S): Rejection {
    try {
      family.validate?.(spec);
      return undefined;
    } catch (error) {
      return { error };
    }
  }

  function teardown() {
    if (!instance) return;
    const old = instance;
    instance = undefined;
    entered = old.hasEntered?.() ?? old.entrancePlayed ?? false;
    if (family.destroy) family.destroy(old);
    else old.destroy();
  }

  function create(base: Draft<S, U, T>): void {
    instance = family.create({
      spec: base.spec,
      appearance: base.appearance,
      structure: base.structure,
      revision: base.revision,
      cues: cuesForCreation(base.cues),
      suppressEntrance: entered,
      callback: callbacks.get,
    });
    entered = false;
    accepted = snapshotDraft(base);
  }

  /** New instance. An invalid draft never replaces the accepted spec; its error follows. */
  function recreate(draft: Draft<S, U, T>, content: Content, validated = false): MountAction {
    const failed =
      accepted && content === 'changed' && !validated ? rejection(draft.spec) : undefined;
    if (failed) hold(draft);
    // A combined edit commits atomically even when a structural option forces
    // recreation. Only a subsequent, independent appearance change may apply.
    const rejectAppearance =
      failed || (content === 'held' && sameMountAppearance(draft.appearance, held!.appearance));
    const base =
      content === 'changed' && !failed
        ? draft
        : {
            ...accepted!,
            appearance: rejectAppearance ? accepted!.appearance : draft.appearance,
            structure: draft.structure,
          };
    // A new chart can fall back to an ordinary base on first mount. During
    // replacement a declined companion must leave the live player untouched.
    if (instance?.[checkReplacement]?.(base) === false) {
      failedReplacement = snapshotDraft(draft);
      if (failed) throw failed.error;
      return 'keep';
    }
    const action = instance || accepted ? 'recreate' : 'create';
    teardown();
    try {
      create(base);
    } catch (error) {
      if (!accepted) throw error;
      const previous = accepted;
      const failures = failed ? [failed.error, error] : [error];
      // First try the accepted content under the requested structure. A held
      // draft already tried that combination above.
      if (base === draft) {
        try {
          create({ ...previous, structure: draft.structure });
          hold(draft);
        } catch (recoveryError) {
          failures.push(recoveryError);
        }
      }
      // If the structure itself failed, restore the complete working view.
      if (!instance && !samePlainData(previous.structure, draft.structure)) {
        try {
          create(previous);
          failedReplacement = snapshotDraft(draft);
        } catch (restoreError) {
          failures.push(restoreError);
        }
      }
      if (failures.length === 1) throw error;
      throw new AggregateError(failures, 'Mount replacement failed');
    }
    if (failed) throw failed.error;
    if (content === 'held') held = { ...held!, appearance: snapshotAppearance(draft.appearance) };
    if (content === 'changed') held = undefined;
    return action;
  }

  /** A spec-derived structure change (graph dimensions, family) needs a valid spec first. */
  function respec(draft: Draft<S, U, T>): MountAction | undefined {
    const derive = family.structureOf;
    if (!derive) return undefined;
    if (
      draft.spec &&
      typeof draft.spec === 'object' &&
      samePlainData(derive(draft.spec), derive(accepted!.spec))
    )
      return undefined;
    const failed = rejection(draft.spec);
    if (failed) {
      hold(draft);
      throw failed.error;
    }
    return recreate(draft, 'changed', true);
  }

  function update(draft: Draft<S, U, T>): MountAction {
    const current = accepted!;
    const options: MountUpdate<U> = cuesForUpdate(draft.cues, current.cues);
    if (draft.revision !== undefined || draft.revision !== current.revision)
      options.revision = draft.revision;
    if (!sameMountAppearance(draft.appearance, current.appearance))
      options.appearance = draft.appearance;
    try {
      if (instance!.update(draft.spec, options) === false) {
        hold(draft);
        return 'keep';
      }
    } catch (error) {
      hold(draft);
      throw error;
    }
    accepted = snapshotDraft(draft);
    held = undefined;
    return 'update';
  }

  function restyle(draft: Draft<S, U, T>, content: Content): MountAction {
    if (content === 'held' && sameMountAppearance(draft.appearance, held!.appearance))
      return 'keep';
    const current = accepted!;
    const changed = !sameMountAppearance(draft.appearance, current.appearance);
    if (changed) instance!.setTheme(draft.appearance);
    const appearance = snapshotAppearance(draft.appearance);
    if (changed) accepted = { ...current, appearance };
    if (content === 'held') held = { ...held!, appearance };
    return changed ? 'restyle' : 'keep';
  }

  function release(draft: Draft<S, U, T>) {
    if (!accepted) return;
    const cues = releaseCues(draft.cues, accepted.cues);
    if (Object.keys(cues).length !== Object.keys(accepted.cues).length)
      accepted = { ...accepted, cues };
  }

  return {
    sync(input) {
      callbacks.set(input.callbacks);
      let draft = readDraft(input);
      if (replacedProp && accepted && samePlainData(replacedProp.spec, draft.spec)) {
        draft = { ...draft, spec: accepted.spec };
      } else {
        replacedProp = undefined;
      }
      if (
        instance &&
        failedReplacement &&
        samePlainData(draft.structure, failedReplacement.structure) &&
        matchesDraft(draft, failedReplacement)
      ) {
        if (sameMountAppearance(draft.appearance, failedReplacement.appearance)) return 'keep';
        const action = restyle(draft, classify(draft));
        failedReplacement = {
          ...failedReplacement,
          appearance: snapshotAppearance(draft.appearance),
        };
        return action;
      }
      failedReplacement = undefined;
      release(draft);
      const content = classify(draft);
      // Returning to the accepted content forgets the rejection, so retyping it reports again.
      if (content === 'same') held = undefined;
      if (!instance || !samePlainData(draft.structure, accepted?.structure))
        return recreate(draft, content);
      if (content === 'changed') return respec(draft) ?? update(draft);
      return restyle(draft, content);
    },
    replaceSpec(spec) {
      if (!instance || !accepted) return 'keep';
      const draft = { ...accepted, spec };
      const prop = replacedProp ?? { spec: accepted.spec };
      // Handle edits are separate from the prop the framework will submit again.
      const refusedProp = held;
      try {
        const action = respec(draft) ?? update(draft);
        if (action !== 'keep') {
          replacedProp = prop;
          failedReplacement = undefined;
        }
        return action;
      } finally {
        held = refusedProp;
      }
    },
    get instance() {
      return instance;
    },
    get accepted() {
      return accepted;
    },
    callback: callbacks.get,
    dispose() {
      teardown();
      failedReplacement = accepted = held = undefined;
      replacedProp = undefined;
      entered = false;
      callbacks.set(undefined);
    },
  };
}

/** Only the two appearance fields count, so extra props on the caller's object never restyle. */
function readAppearance(value: AppearanceOptions | undefined): AppearanceOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return { theme: value.theme, darkMode: value.darkMode };
}

function readDraft<S, U, T, C>(input: MountBindingInput<S, U, T, C>): Draft<S, U, T> {
  return {
    spec: input.spec,
    appearance: readAppearance(input.appearance),
    structure: input.structure,
    revision: input.revision,
    cues: input.cues ?? {},
  };
}
