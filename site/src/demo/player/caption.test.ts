/** Captions mirror the resolved control's accessible name and single-line value. */
import { afterEach, describe, expect, it } from "vitest";
import { captionFor } from "./caption";
import { click, drag, type } from "./script";

const target = { role: "button", name: "unused after resolution" };

/** Builds a real control, including its labels, in the document. */
function control(markup: string): HTMLElement {
  document.body.innerHTML = markup;
  const element = document.getElementById("control");
  if (!element) throw new Error("The caption fixture has no control.");
  return element;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("captions", () => {
  it("names a button by its text and a checkbox by its label", () => {
    expect(
      captionFor(click(target), control('<button id="control">Grouped column</button>')),
    ).toEqual({ kind: "press", label: "Grouped column" });
    expect(
      captionFor(
        click(target),
        control('<label>End labels<input id="control" type="checkbox"></label>'),
      ),
    ).toEqual({ kind: "press", label: "End labels" });
  });

  it.each(["text", "search"])("mirrors a clicked %s input with its current value", (kind) => {
    expect(
      captionFor(
        click(target),
        control(`<label>Title<input id="control" type="${kind}" value="Revenue"></label>`),
      ),
    ).toEqual({ kind: "type", label: "Title", text: "Revenue" });
  });

  it("keeps a multiline field out of the single-line value caption", () => {
    expect(
      captionFor(
        click(target),
        control('<label>Notes<textarea id="control">First\nSecond</textarea></label>'),
      ),
    ).toEqual({ kind: "press", label: "Notes" });
  });

  it("reports the text so far for a typed step, including arrival before any characters", () => {
    const field = control('<label>Title<input id="control" value="Old"></label>');
    expect([
      captionFor(type(target, "Revenue"), field),
      captionFor(type(target, "Revenue"), field, "Rev"),
    ]).toEqual([
      { kind: "type", label: "Title", text: "" },
      { kind: "type", label: "Title", text: "Rev" },
    ]);
  });

  it("names a drag by the slider aria-label", () => {
    expect(
      captionFor(
        drag(target, { x: 12, y: 0 }, 100),
        control('<div id="control" role="slider" aria-label="Width"></div>'),
      ),
    ).toEqual({ kind: "drag", label: "Width" });
  });

  it("uses a caption override and falls back to the accessible name for an empty override", () => {
    const button = control('<button id="control">Grouped column</button>');
    expect([
      captionFor(click(target, { caption: "Change chart" }), button),
      captionFor(click(target, { caption: "" }), button),
    ]).toEqual([
      { kind: "press", label: "Change chart" },
      { kind: "press", label: "Grouped column" },
    ]);
  });

  it("reports nothing for an unnamed control", () => {
    expect(captionFor(click(target), control('<button id="control"></button>'))).toBeNull();
  });
});
