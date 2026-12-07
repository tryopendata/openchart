/** Loads the copied player after hydration while the hero chart renders independently. */
import { type RefObject, useLayoutEffect } from "react";
import { click, wait } from "../../../demo/player/script";
import { DemoControl } from "../../../demo/react/DemoControl";
import { useDemo } from "../../../demo/react/use-demo";

/** The reader gets a moment on Line + Coal before the one change. */
const HERO_SCRIPT = [wait(1800), click({ role: "button", name: "Gas" })];

type Props = {
  root: RefObject<HTMLDivElement | null>;
  mounted: boolean;
  readerAlreadyInput: boolean;
  reset: () => void;
  showEnd: () => void;
  onMounted: () => void;
};

/** Preserves input received before this chunk loaded, with Replay after that takeover. */
export default function HeroDemo({
  root,
  mounted,
  readerAlreadyInput,
  reset,
  showEnd,
  onMounted,
}: Props) {
  const player = useDemo(
    root,
    HERO_SCRIPT,
    { reset, showEnd },
    {
      label: "hero desk",
      autoplay: !readerAlreadyInput,
      dock: { stageRef: root, docked: mounted ? false : null },
    },
  );
  useLayoutEffect(() => {
    onMounted();
  }, [onMounted]);
  return (
    <DemoControl
      player={{ ...player, status: player.status === "ready" ? "done" : player.status }}
    />
  );
}
