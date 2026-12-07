/**
 * The motion island: one payrolls chart and a bench of controls beside it.
 * The demo player adds one month after the first figure stops.
 * "Replay entrance" re-creates the chart, "Next month" adds a month of data (a
 * data update the library animates), and the animation choice rewrites the
 * spec's `animation` field. The chart takes the width, with the controls in one
 * row above it; the spec excerpt, read off the live spec with the field the last
 * control changed marked, waits behind a collapsed "View the spec" disclosure. The chart animates through the library's own
 * transitions; under reduced motion the library skips them and the controls
 * still change the chart.
 *
 * Every control is disabled until the island hydrates, so the server's HTML
 * never offers a control that cannot work yet.
 */
import {
  lazy,
  type ReactNode,
  Suspense,
  type SyntheticEvent,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { LiveChart } from "../../shared/LiveChart";
import { useHydrated } from "../../shared/use-hydrated";
import { useMediaQuery } from "../../shared/use-media-query";
import {
  type ChangedField,
  FIRST_MONTHS,
  MOTION_CHOICES,
  type MotionChoice,
  monthName,
  motionExcerpt,
  nextMonthCount,
  payrollSpec,
} from "./motion-spec";

const MotionReplayDemo = lazy(() => import("./MotionReplayDemo"));

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export type MotionReplayProps = {
  /** The static SVGs of the opening chart. */
  children?: ReactNode;
};

/** Why "Replay entrance" can do nothing, or null when it can play. */
function replayBlockedReason(choice: MotionChoice, reducedMotion: boolean): string | null {
  if (reducedMotion) return "Replay is off: your system asks for reduced motion.";
  if (choice === "off") return "Replay is off while animation is false.";
  return null;
}

/** The motion section's chart and control bench. */
export function MotionReplay({ children }: MotionReplayProps) {
  const [months, setMonths] = useState(FIRST_MONTHS);
  const [choice, setChoice] = useState<MotionChoice>("fluid");
  const [mountKey, setMountKey] = useState(0);
  const [lastChange, setLastChange] = useState<ChangedField | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const readerInput = useRef(false);
  const onMounted = useCallback(() => setMounted(true), []);
  const rememberInput = (event: SyntheticEvent) => {
    if (!event.isTrusted) return;
    const native = event.nativeEvent;
    if (
      native instanceof PointerEvent &&
      native.type === "pointerdown" &&
      (native.pointerType === "touch" || native.pointerType === "pen")
    )
      return;
    readerInput.current = true;
  };
  const resetDemo = () => {
    setMonths(FIRST_MONTHS);
    setLastChange(null);
  };
  const showDemoEnd = () => {
    setMonths(FIRST_MONTHS + 1);
    setLastChange("data");
  };
  const hydrated = useHydrated();
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY, false);
  const reasonId = useId();
  const spec = useMemo(() => payrollSpec(months, choice), [months, choice]);
  const following = nextMonthCount(months);
  const blocked = replayBlockedReason(choice, reducedMotion);

  return (
    <div
      ref={root}
      className="motion-bench-layout"
      onPointerDownCapture={rememberInput}
      onClickCapture={rememberInput}
      onKeyDownCapture={rememberInput}
    >
      <div className="motion-controls">
        <div className="motion-buttons">
          <button
            type="button"
            className="btn"
            disabled={!hydrated || blocked !== null}
            aria-describedby={blocked === null ? undefined : reasonId}
            onClick={() => setMountKey((key) => key + 1)}
          >
            Replay entrance
          </button>
          <button
            type="button"
            className="btn"
            disabled={!hydrated}
            onClick={() => {
              setMonths(following);
              setLastChange("data");
            }}
          >
            {following > months ? "Next month" : `Back to ${monthName(FIRST_MONTHS)}`}
          </button>
        </div>

        <fieldset className="motion-choice" disabled={!hydrated}>
          <legend className="motion-legend">Animation</legend>
          {MOTION_CHOICES.map((option) => (
            <label key={option} className="motion-option">
              <input
                type="radio"
                name="motion-animation"
                value={option}
                checked={choice === option}
                onChange={() => {
                  setChoice(option);
                  setLastChange("animation");
                }}
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>

        <p className="motion-note" data-motion-months>
          Showing January to {monthName(months)}
        </p>
        <div className="motion-demo-slot">
          {hydrated ? (
            <Suspense fallback={null}>
              <MotionReplayDemo
                root={root}
                mounted={mounted}
                readerInput={readerInput}
                reset={resetDemo}
                showEnd={showDemoEnd}
              />
            </Suspense>
          ) : null}
        </div>
      </div>
      {hydrated && blocked !== null ? (
        <p id={reasonId} className="motion-reason">
          {blocked}
        </p>
      ) : null}

      <LiveChart spec={spec} mountKey={mountKey} className="motion-chart" onMounted={onMounted}>
        {children}
      </LiveChart>

      <p className="motion-reduced">
        The library follows the reader's reduced-motion setting. With it on, these controls still
        change the chart, and nothing animates.
      </p>

      <details className="motion-spec">
        <summary>View the spec</summary>
        <pre className="motion-excerpt" data-motion-excerpt>
          {motionExcerpt(spec, lastChange).map((line) => (
            <span key={line.key} className="motion-line" data-changed={line.changed || undefined}>
              {line.text}
              {"\n"}
            </span>
          ))}
        </pre>
      </details>
    </div>
  );
}
