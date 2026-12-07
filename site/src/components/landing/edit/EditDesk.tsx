/** Connects the chart's onEdit callback to the reducer and session storage. */
import type { EditTransaction } from "@opendata-ai/openchart-core";
import type { ChartHandle } from "@opendata-ai/openchart-react";
import {
  type CSSProperties,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { watchReaderInput } from "../../../demo/player/reader-input";
import { loadChartLibrary, Mounted, useChartModule } from "../../shared/LiveChart";
import { usePageChartTheme } from "../../shared/page-theme";
import { StillNote } from "../../shared/StillNote";
import { useLoadFailed } from "../../shared/use-load-failed";
import { CALLOUT_INDEX, type Offset, specWithOffset } from "./callout-offset";
import { EditReadout, type EditReadoutProps } from "./EditReadout";
import { startOffset } from "./edit-spec";
import type { EditAction, EditState } from "./edit-state";
import { initialEditState } from "./initial-edit-state";
import { useEditTools } from "./use-edit-tools";
import { usePlotTop } from "./use-plot-top";

/** Everything the live chart waits for; if any of it fails, the chart stays a still. */
const loadLiveCode = () => Promise.all([loadChartLibrary(), import("./edit-tools")]);

const EditDemo = lazy(() => import("./EditDemo"));

const CALLOUT_REF = {
  type: "annotation",
  index: CALLOUT_INDEX,
  path: `/annotations/${CALLOUT_INDEX}`,
} as const;

export type EditDeskProps = Pick<EditReadoutProps, "howTo"> & {
  /** Where the plot starts in the static drawings beside the spec column, in px from the chart's top. */
  staticPlotTops: { lg: number; xl: number };
  /** The static SVGs the island shows until the chart is live. */
  children?: ReactNode;
};

/** The editable chart with its readout and Reset. */
export function EditDesk({ howTo, staticPlotTops, children }: EditDeskProps) {
  const module = useChartModule();
  const tools = useEditTools();
  const liveFailed = useLoadFailed(loadLiveCode);
  const { theme, darkMode } = usePageChartTheme();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const readerInput = useRef(false);
  const handle = useRef<ChartHandle>(null);
  const [state, setState] = useState<EditState>(initialEditState);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [live, setLive] = useState(false);
  const [restored, setRestored] = useState(false);
  const [dragTransaction, setDragTransaction] = useState<EditTransaction | null>(null);
  const acceptsTitle = useCallback(
    (text: string) => {
      const title = handle.current?.instance?.layout.chrome.title;
      return tools && title ? tools.acceptsTitleAtLayout(text, title) : false;
    },
    [tools],
  );
  const [preview, setPreview] = useState<Offset | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const dispatch = useCallback(
    (action: EditAction) => {
      if (!tools) return;
      const previous = stateRef.current;
      const next = tools.reduceEdit(previous, action, acceptsTitle);
      stateRef.current = next;
      setState(next);
      if (next.saved === previous.saved && action.type !== "reset") return;
      try {
        if (next.saved === null) sessionStorage.removeItem(tools.STORAGE_KEY);
        else sessionStorage.setItem(tools.STORAGE_KEY, next.saved);
        setStorageAvailable(true);
      } catch (error) {
        setStorageAvailable(false);
        console.warn("Edit section: session storage is unavailable; edits stay in memory.", error);
        setState((current) => ({
          ...current,
          status: `${current.status} Session storage is unavailable.`,
        }));
      }
    },
    [tools, acceptsTitle],
  );
  useEffect(() => {
    if (!tools || !live) return;
    let active = true;
    document.fonts.ready.then(() => {
      if (!active) return;
      try {
        const saved = sessionStorage.getItem(tools.STORAGE_KEY);
        const restored = tools.restoreEditState(saved, acceptsTitle);
        setState(restored);
        if (saved !== null && restored.saved === null) sessionStorage.removeItem(tools.STORAGE_KEY);
        setStorageAvailable(true);
      } catch (error) {
        setStorageAvailable(false);
        console.warn(
          "Edit section: saved edits could not be restored; using the starting chart.",
          error,
        );
      }
      setRestored(true);
    });
    return () => {
      active = false;
    };
  }, [tools, live, acceptsTitle]);
  const markLive = useCallback(() => setLive(true), []);
  const title = state.spec.chrome?.title;
  const plotTop = usePlotTop({
    stage,
    handle,
    live,
    title: typeof title === "string" ? title : (title?.text ?? ""),
  });
  const [demoRunning, setDemoRunning] = useState(false);

  useEffect(() => {
    if (!tools || !live || !stage.current) return;
    return tools.watchCalloutDrag(
      stage.current,
      () => {
        const layout = handle.current?.instance?.layout;
        return layout ? { layout, spec: stateRef.current.spec } : null;
      },
      setDragTransaction,
    );
  }, [tools, live]);

  useEffect(() => {
    const figure = root.current?.closest("figure");
    if (!figure) return;
    const latch = () => {
      readerInput.current = true;
    };
    const stop = watchReaderInput(figure, latch);
    // A callout touch starts an edit; a touch on the plot may scroll.
    const pointer = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-demo-control]")) return;
      if (!event.isTrusted || (event.pointerType !== "touch" && event.pointerType !== "pen"))
        return;
      if (
        event.pointerType === "pen" ||
        (event.target instanceof Element &&
          event.target.closest(".oc-annotation-text, .edit-reset"))
      )
        latch();
    };
    figure.addEventListener("pointerdown", pointer, true);
    return () => {
      stop();
      figure.removeEventListener("pointerdown", pointer, true);
    };
  }, []);

  // A refused gesture redraws the accepted spec to clear the library's drag preview.
  const liveSpec = useMemo(() => {
    const spec = preview ? specWithOffset(state.spec, preview) : state.spec;
    return { ...structuredClone(spec), ...(preview ? { animation: false } : {}), watermark: false };
  }, [state, preview]);
  const applyEdit = useCallback(
    (transaction: EditTransaction) => {
      setDragTransaction(null);
      dispatch({ type: "edit", transaction });
    },
    [dispatch],
  );
  const commitDemo = useCallback(
    (value: Offset) => {
      if (tools) applyEdit(tools.moveTransaction(value));
      setPreview(null);
    },
    [applyEdit, tools],
  );
  const resetDemo = useCallback(() => dispatch({ type: "reset" }), [dispatch]);
  const reset = useCallback(() => {
    flushSync(() => dispatch({ type: "reset" }));
    handle.current?.select(CALLOUT_REF);
  }, [dispatch]);
  const undo = useCallback(() => {
    flushSync(() => dispatch({ type: "undo" }));
    handle.current?.select(CALLOUT_REF);
  }, [dispatch]);

  useEffect(() => {
    if (live && tools && root.current) return tools.relayDetachedTouches(root.current);
  }, [live, tools]);

  useEffect(() => {
    if (!live || !tools || !stage.current) return;
    return tools.guardEdits(stage.current, {
      selectCallout: () => handle.current?.select(CALLOUT_REF),
      selectTitle: () =>
        handle.current?.select({ type: "chrome", key: "title", path: "/chrome/title" }),
      titleSelected: () => {
        const selected = handle.current?.getSelectedElement();
        return selected?.type === "chrome" && selected.key === "title";
      },
      deselect: () => handle.current?.deselect(),
      calloutSelected: () => {
        const selected = handle.current?.getSelectedElement();
        return selected?.type === "annotation" && selected.index === CALLOUT_INDEX;
      },
    });
  }, [live, tools]);

  const deskStyle = {
    "--edit-plot-top-lg": `${staticPlotTops.lg}px`,
    "--edit-plot-top-xl": `${staticPlotTops.xl}px`,
    ...(plotTop === null ? {} : { "--edit-plot-top": `${plotTop}px` }),
  } as CSSProperties;

  return (
    <div className="edit-desk" ref={root} style={deskStyle} data-live={live ? "" : undefined}>
      <div className="edit-stage" ref={stage} data-edit-chart>
        {module && tools ? (
          <>
            <module.Chart
              ref={handle}
              spec={liveSpec}
              theme={theme}
              darkMode={darkMode}
              interaction="edit"
              onEdit={applyEdit}
              className="edit-live"
            />
            <Mounted onMounted={markLive} />
          </>
        ) : (
          children
        )}
      </div>
      <EditReadout
        howTo={howTo}
        liveRow={
          tools && (dragTransaction || preview)
            ? tools.transactionLine(
                dragTransaction ?? tools.moveTransaction(preview ?? startOffset),
              )
            : null
        }
        state={state}
        resettable={state.saved !== null}
        busy={demoRunning}
        storageAvailable={storageAvailable}
        demoControl={
          live && restored ? (
            <Suspense fallback={null}>
              <EditDemo
                root={root}
                stage={stage}
                readerInput={readerInput}
                reset={resetDemo}
                saved={state.saved !== null}
                setOffset={setPreview}
                commit={commitDemo}
                onPlaying={setDemoRunning}
              />
            </Suspense>
          ) : null
        }
        onReset={reset}
        onUndo={undo}
      />
      <StillNote failed={liveFailed} className="edit-still-note" />
    </div>
  );
}
