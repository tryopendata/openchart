/**
 * Vue Race component: a thin wrapper around the vanilla race mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * race. Restyles and updates keep the playhead, pause and entity identity; a recreation
 * hands the old race's playback state to the new one.
 */
import type {
  CompileOptions,
  DarkMode,
  RaceFrame,
  RaceSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  createRace,
  type MountFamily,
  type RaceInstance,
  type RaceMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref } from 'vue';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
  listensForDiagnostics,
} from './binding/diagnostics';
import { preflightRace } from './binding/preflight';
import { mountTarget, useMountBinding } from './binding/use-mount-binding';

type RaceState = ReturnType<RaceInstance['getState']>;

/** Creation-only options. A change recreates the race. */
interface RaceStructure {
  autoResize?: boolean;
  watermark?: boolean;
  /** Whether the host listens through `onDiagnostic`. */
  diagnostics: boolean;
}

/** Options and callbacks for a mounted race chart. */
export interface RaceProps {
  spec: RaceSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  class?: string;
  style?: string | CSSProperties;
  autoResize?: boolean;
  watermark?: boolean;
  onWarn?: RaceMountOptions['onWarn'];
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  onPeriod?: (period: RaceFrame['period']) => void;
}

/** Render an interactive race chart. */
export const Race = /* @__PURE__ */ defineComponent({
  name: 'Race',
  props: {
    spec: { type: Object as PropType<RaceSpec>, required: true },
    theme: { type: Object as PropType<ThemeConfig>, default: undefined },
    darkMode: { type: String as PropType<DarkMode>, default: undefined },
    class: { type: String, default: undefined },
    style: { type: [String, Object] as PropType<string | CSSProperties>, default: undefined },
    autoResize: { type: Boolean, default: undefined },
    watermark: { type: Boolean, default: undefined },
    onWarn: { type: Function as PropType<RaceProps['onWarn']>, default: undefined },
    onDiagnostic: {
      type: Function as PropType<CompileOptions['onDiagnostic']>,
      default: undefined,
    },
    // Vue skips listener-only changes for declared emits. Track this listener as a prop.
    onPeriod: { type: Function as PropType<RaceProps['onPeriod']>, default: undefined },
    onPeriodOnce: { type: Function as PropType<RaceProps['onPeriod']>, default: undefined },
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const appearance = useMountAppearance(() => props);
    // Playback state of the race being replaced, handed to its successor.
    let carried: RaceState | undefined;
    let unsubscribe: (() => void) | undefined;
    let subscribed: { instance: RaceInstance; listening: boolean } | undefined;

    // The race has no entrance lifecycle: a recreation carries its playhead, speed and pause
    // through `initialState` instead of a suppressed entrance.
    const family: MountFamily<RaceInstance, RaceSpec, object, RaceStructure, DiagnosticCallbacks> =
      {
        validate: preflightRace,
        create(creation) {
          const { diagnostics, ...structure } = creation.structure ?? { diagnostics: false };
          const race = createRace(mountTarget(containerRef), creation.spec, {
            ...creation.appearance,
            ...structure,
            ...diagnosticSinks(creation.callback, diagnostics),
            initialState: carried,
          });
          carried = undefined;
          return race;
        },
        destroy(race) {
          carried = race.getState();
          release();
          race.destroy();
        },
      };

    function release() {
      unsubscribe?.();
      unsubscribe = undefined;
      subscribed = undefined;
    }

    /** Follows the live instance and whether a period listener is present. */
    function subscribe(race: RaceInstance | undefined) {
      const listening = Boolean(props.onPeriod || props.onPeriodOnce);
      if (subscribed?.instance === race && subscribed?.listening === listening) return;
      release();
      if (!race) return;
      subscribed = { instance: race, listening };
      if (listening) unsubscribe = race.on('period', (period) => emit('period', period));
    }

    const { instance } = useMountBinding(family, {
      container: containerRef,
      deep: true,
      read: () => ({
        spec: props.spec,
        appearance: appearance(),
        structure: {
          autoResize: props.autoResize,
          watermark: props.watermark,
          diagnostics: listensForDiagnostics(props),
        },
        callbacks: {
          ...diagnosticCallbacks(props),
          // Read so a listener change alone schedules a sync that resubscribes.
          onPeriod: props.onPeriod ?? props.onPeriodOnce,
        },
      }),
      afterSync: subscribe,
      beforeDispose: release,
    });

    expose({
      /** Resample publisher CSS without changing explicit appearance. */
      refreshTheme(): void {
        instance.value?.refreshTheme();
      },
      get instance() {
        return instance.value ?? null;
      },
    });

    return () =>
      h('div', {
        ref: containerRef,
        class: ['oc-root', props.class],
        style: props.style,
      });
  },
});
