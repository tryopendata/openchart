/** Exercises the first-input hook through DOM events and a mounted React effect. */
import { renderHook } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useFirstInput } from "./use-first-input";

function fixture() {
  const root = createRef<HTMLDivElement>();
  root.current = document.createElement("div");
  root.current.innerHTML = "<p>Transcript</p><button data-demo-control><span>Pause</span></button>";
  document.body.append(root.current);
  const inputs: string[] = [];
  const mounted = renderHook(({ label }) => useFirstInput(root, () => inputs.push(label)), {
    initialProps: { label: "first" },
  });
  const transcript = root.current.querySelector("p");
  const control = root.current.querySelector("span");
  if (!transcript || !control) throw new Error("The input fixture is missing its targets.");
  return { ...mounted, root, transcript, control, inputs };
}

/** happy-dom has no browser input driver; trust is supplied at that boundary. */
function trusted(event: Event): Event {
  Object.defineProperty(event, "isTrusted", { value: true });
  return event;
}

afterEach(() => document.body.replaceChildren());

describe("useFirstInput", () => {
  it.each(["pointerdown", "click", "keydown"])("handles the first trusted %s once", (type) => {
    const { transcript, inputs, rerender } = fixture();
    const event =
      type === "keydown"
        ? new KeyboardEvent(type, { bubbles: true, key: "Enter" })
        : new PointerEvent(type, { bubbles: true, pointerType: "mouse" });
    transcript.addEventListener(type, (input) => input.stopPropagation());
    transcript.dispatchEvent(trusted(event));
    expect(inputs).toEqual(["first"]);
    transcript.dispatchEvent(trusted(new MouseEvent("click", { bubbles: true })));
    rerender({ label: "later" });
    transcript.dispatchEvent(trusted(new KeyboardEvent("keydown", { bubbles: true })));
    transcript.dispatchEvent(trusted(new MouseEvent("click", { bubbles: true })));
    expect(inputs).toEqual(["first"]);
  });

  it("ignores synthetic input, touch and pen presses, own controls and input outside the root", () => {
    const { transcript, control, inputs, rerender } = fixture();
    for (const type of ["pointerdown", "click", "keydown"]) {
      transcript.dispatchEvent(new Event(type, { bubbles: true }));
      control.dispatchEvent(trusted(new Event(type, { bubbles: true })));
      document.body.dispatchEvent(trusted(new Event(type, { bubbles: true })));
    }
    for (const pointerType of ["touch", "pen"]) {
      transcript.dispatchEvent(
        trusted(new PointerEvent("pointerdown", { bubbles: true, pointerType })),
      );
    }
    expect(inputs).toEqual([]);
    rerender({ label: "current" });
    transcript.dispatchEvent(trusted(new MouseEvent("click", { bubbles: true })));
    expect(inputs).toEqual(["current"]);
  });

  it.each(["touch", "pen"])("accepts a %s click after ignoring its pointerdown", (pointerType) => {
    const { transcript, inputs } = fixture();
    transcript.dispatchEvent(
      trusted(new PointerEvent("pointerdown", { bubbles: true, pointerType })),
    );
    expect(inputs).toEqual([]);
    transcript.dispatchEvent(trusted(new PointerEvent("click", { bubbles: true, pointerType })));
    expect(inputs).toEqual(["first"]);
    transcript.dispatchEvent(trusted(new KeyboardEvent("keydown", { bubbles: true })));
    expect(inputs).toEqual(["first"]);
  });

  it("removes its listeners on unmount", () => {
    const { transcript, inputs, unmount } = fixture();
    unmount();
    transcript.dispatchEvent(trusted(new MouseEvent("click", { bubbles: true })));
    expect(inputs).toEqual([]);
  });
});
