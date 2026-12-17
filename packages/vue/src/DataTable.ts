/**
 * DataTable component: Vue wrapper around the vanilla table mount.
 *
 * The shared mount binding decides whether a prop change updates, restyles or recreates the
 * table. Sort, search and page can be controlled through props and are applied in place.
 */

import type {
  CompileOptions,
  DarkMode,
  SortState,
  TableSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import type { TableState } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType, ref, watch } from 'vue';
import { useMountAppearance } from './binding/appearance';
import { diagnosticCallbacks } from './binding/diagnostics';
import { tableFamily } from './binding/table-family';
import { useMountBinding } from './binding/use-mount-binding';

export interface DataTableProps {
  spec: TableSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  class?: string;
  style?: string | CSSProperties;
  sort?: SortState | null;
  search?: string;
  page?: number;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
}

export const DataTable = /* @__PURE__ */ defineComponent({
  name: 'DataTable',
  props: {
    spec: {
      type: Object as PropType<TableSpec>,
      required: true,
    },
    theme: {
      type: Object as PropType<ThemeConfig>,
      default: undefined,
    },
    darkMode: {
      type: String as PropType<DarkMode>,
      default: undefined,
    },
    class: {
      type: String,
      default: undefined,
    },
    style: {
      type: [String, Object] as PropType<string | CSSProperties>,
      default: undefined,
    },
    sort: {
      type: [Object, null] as PropType<SortState | null>,
      default: undefined,
    },
    search: {
      type: String,
      default: undefined,
    },
    page: {
      type: Number,
      default: undefined,
    },
    // Vue skips updates for declared emit listeners. Read these as props so
    // the affordance follows @row-click while Vue still dispatches the event.
    onRowClickOnce: {
      type: Function as PropType<(row: Record<string, unknown>) => void>,
      default: undefined,
    },
    onRowClick: {
      type: Function as PropType<(row: Record<string, unknown>) => void>,
      default: undefined,
    },
    onWarn: { type: Function as PropType<(message: string) => void>, default: undefined },
    onDiagnostic: {
      type: Function as PropType<CompileOptions['onDiagnostic']>,
      default: undefined,
    },
  },
  emits: {
    'update:sort': (_sort: SortState | null) => true,
    'update:search': (_query: string) => true,
    'update:page': (_page: number) => true,
  },
  setup(props, { emit, expose }) {
    const containerRef = ref<HTMLDivElement | null>(null);
    const rowEmitted = ref(false);
    const sendRow = (row: Record<string, unknown>) => {
      if (props.onRowClickOnce) rowEmitted.value = true;
      (emit as (name: string, value: unknown) => void)('row-click', row);
    };
    const appearance = useMountAppearance(() => props);

    function isControlled(): boolean {
      return props.sort !== undefined || props.search !== undefined || props.page !== undefined;
    }

    function controlledState() {
      return { sort: props.sort ?? null, search: props.search ?? '', page: props.page ?? 0 };
    }

    const family = tableFamily(containerRef, () => ({
      autoResize: true,
      ...(isControlled() ? { externalState: controlledState() } : {}),
    }));

    const { instance } = useMountBinding(family, {
      container: containerRef,
      deep: true,
      read: () => ({
        spec: props.spec,
        appearance: appearance(),
        callbacks: {
          ...diagnosticCallbacks(props),
          onRowClick:
            props.onRowClick || (props.onRowClickOnce && !rowEmitted.value) ? sendRow : undefined,
          onStateChange: (state: TableState) => {
            if (state.sort !== undefined) emit('update:sort', state.sort);
            if (state.search !== undefined) emit('update:search', state.search);
            if (state.page !== undefined) emit('update:page', state.page);
          },
        },
      }),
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

    // Controlled reader state applies in place, keeping the focused cell.
    watch([() => props.sort, () => props.search, () => props.page], () => {
      if (!instance.value || !isControlled()) return;
      instance.value.setState(controlledState());
    });

    const rootClass = () => {
      const base = 'oc-table-root';
      return props.class ? `${base} ${props.class}` : base;
    };

    return () =>
      h('div', {
        ref: containerRef,
        class: rootClass(),
        style: props.style,
      });
  },
});
