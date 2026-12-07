/**
 * The HeroDesk island: editorial form tabs, fuel spotlight focus strip, the
 * live chart/table stage at full width, a short excerpt of the active spec under
 * it at 700px and wider, and the full spec closed in a disclosure underneath,
 * wired to the pure desk reducer. The server renders the default
 * view (`Line` + `Coal`) with the static SVG pair (passed as children), plain
 * non-interactive lists for the controls, and the spec closed. The
 * landing demo plays once when it enters view after hydration. The reader's
 * first pointer, key or mouse input stops it for good and leaves the controls
 * live. Pause holds playback; Replay resets to Line + Coal and plays again.
 * Reduced motion keeps Line + Coal without playback. The server renders a
 * script state at the live size, so playback starts without a layout shift.
 */
import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  type HeroFormId,
  type HeroFuel,
  type HeroSpotlight,
  heroSpecDiff,
} from "../../../landing/hero";
import { useHydrated } from "../../shared/use-hydrated";
import { useMotionTools } from "../../shared/use-motion-tools";
import { deskReducer, INITIAL_DESK_STATE } from "./desk-state";
import { FormTabs } from "./FormTabs";
import { HeroStage } from "./HeroStage";
import { SpecDisclosure } from "./SpecDisclosure";
import { SpecExcerpt } from "./SpecExcerpt";
import { SpotlightPicker } from "./SpotlightPicker";
import { heroSpecExcerpt } from "./spec-excerpt";
import { revealAddedLines } from "./spec-reveal";

const HeroDemo = lazy(() => import("./HeroDemo"));

/** Props for `HeroDesk`. */
export type HeroDeskProps = {
  /** The static SVGs of the default view, shown until the live stage has drawn. */
  children?: ReactNode;
};

/** Interactive hero desk wiring form tabs, fuel spotlighting, live stage, and spec disclosure. */
export default function HeroDesk({ children }: HeroDeskProps) {
  const [state, dispatch] = useReducer(deskReducer, INITIAL_DESK_STATE);
  const [mounted, setMounted] = useState(false);
  const [animateEnter, setAnimateEnter] = useState(false);
  const [specOpen, setSpecOpen] = useState(false);
  const hydrated = useHydrated();
  const root = useRef<HTMLDivElement>(null);
  const [playerMounted, setPlayerMounted] = useState(false);
  const [readerAlreadyInput, setReaderAlreadyInput] = useState(false);
  const onPlayerMounted = useCallback(() => setPlayerMounted(true), []);
  useLayoutEffect(() => {
    const desk = root.current;
    if (!desk || playerMounted) return;
    const input = (event: Event) => {
      if (!event.isTrusted) return;
      if (
        event instanceof PointerEvent &&
        event.type === "pointerdown" &&
        (event.pointerType === "touch" || event.pointerType === "pen")
      )
        return;
      setReaderAlreadyInput(true);
    };
    const events = ["pointerdown", "click", "keydown"] as const;
    for (const type of events) desk.addEventListener(type, input, { capture: true });
    return () => {
      for (const type of events) desk.removeEventListener(type, input, { capture: true });
    };
  }, [playerMounted]);
  const resetDemo = useCallback(() => {
    setAnimateEnter(false);
    dispatch({ type: "set-form", form: "line" });
    dispatch({ type: "set-spotlight", spotlight: "Coal" });
  }, []);
  const showDemoEnd = useCallback(() => {
    dispatch({ type: "set-form", form: "line" });
    dispatch({ type: "set-spotlight", spotlight: "Gas" });
  }, []);
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const tabId = (form: HeroFormId) => `${baseId}-tab-${form}`;

  const diff = useMemo(
    () => heroSpecDiff(state.form, state.spotlight),
    [state.form, state.spotlight],
  );

  const [excerpt, setExcerpt] = useState(() => ({
    spec: diff.spec,
    lines: heroSpecExcerpt(diff.spec),
  }));
  // Compare during render so consecutive selections use the previous selection.
  if (excerpt.spec !== diff.spec) {
    setExcerpt({ spec: diff.spec, lines: heroSpecExcerpt(diff.spec, excerpt.spec) });
  }

  const tools = useMotionTools("the hero desk");
  const pane = useRef<HTMLElement>(null);

  // While the spec is open, reveal the added lines on every form or spotlight change.
  // Closed, nothing runs: the lines settle in place when the reader opens the disclosure.
  const viewKey = `${state.form}:${state.spotlight}`;
  const shownKey = useRef(viewKey);
  useEffect(() => {
    if (!pane.current || shownKey.current === viewKey) return;
    shownKey.current = viewKey;
    if (!specOpen) return;
    return revealAddedLines(pane.current, tools);
  }, [viewKey, tools, specOpen]);

  const onSpecToggle = useCallback((open: boolean) => {
    setSpecOpen(open);
    // Opening lands on the active view's added lines, without motion.
    if (open && pane.current) revealAddedLines(pane.current, null);
  }, []);

  const onMounted = useCallback(() => setMounted(true), []);
  const onSelectForm = useCallback((form: HeroFormId) => {
    setAnimateEnter(true);
    dispatch({ type: "set-form", form });
  }, []);
  const onSelectSpotlight = useCallback(
    (spotlight: HeroSpotlight) => dispatch({ type: "set-spotlight", spotlight }),
    [],
  );
  const onRowSelectFuel = useCallback(
    (fuel: HeroFuel) => dispatch({ type: "toggle-spotlight", fuel }),
    [],
  );

  return (
    <div ref={root} className="hero-desk">
      <FormTabs
        interactive={mounted}
        current={state.form}
        panelId={panelId}
        tabId={tabId}
        onSelect={onSelectForm}
      />
      <SpotlightPicker
        interactive={mounted}
        current={state.spotlight}
        onSelect={onSelectSpotlight}
        control={
          hydrated ? (
            <Suspense fallback={null}>
              <HeroDemo
                root={root}
                mounted={mounted}
                readerAlreadyInput={readerAlreadyInput}
                reset={resetDemo}
                showEnd={showDemoEnd}
                onMounted={onPlayerMounted}
              />
            </Suspense>
          ) : null
        }
      />
      <HeroStage
        form={state.form}
        spec={diff.spec}
        interactive={mounted}
        animateEnter={animateEnter}
        panelId={panelId}
        activeTabId={tabId(state.form)}
        onMounted={onMounted}
        onRowSelectFuel={onRowSelectFuel}
      >
        {children}
      </HeroStage>
      <SpecExcerpt lines={excerpt.lines} />
      <SpecDisclosure ref={pane} diff={diff} hydrated={hydrated} onToggle={onSpecToggle} />
    </div>
  );
}
