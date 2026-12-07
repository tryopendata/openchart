/** Exercises the edit policy through the reducer and saved-field reader. */
import { type EditTransaction, heuristicMeasure } from "@opendata-ai/openchart-core";
import { compileChart } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { chartTheme } from "../../../lib/demo/chart-theme";
import { specWithOffset } from "./callout-offset";
import { editSpec, startOffset } from "./edit-spec";
import {
  currentOffset,
  initialEditState,
  moveTransaction,
  reduceEdit,
  restoreEditState,
  transactionLine,
} from "./edit-state";
import { titleFitsLines } from "./title-layout";

const title = (text: string): EditTransaction => ({
  ops: [{ op: "set", path: "/chrome/title", value: { text } }],
});
const edit = (transaction: EditTransaction) =>
  reduceEdit(initialEditState(), { type: "edit", transaction });

describe("the edit handler", () => {
  it("accepts the library's three-op move as one row and saves the exact offset", () => {
    const transaction = moveTransaction({ dx: -40.5, dy: 38.0007286012 });
    const state = edit(transaction);
    expect(currentOffset(state.spec)).toEqual({ dx: -40.5, dy: 38.0007286012 });
    expect(state.log).toEqual([
      { id: 1, text: 'set /annotations/0/offset {"dx":-40.5,"dy":38} +2 more' },
    ]);
    expect(state.status).toBe("Moved the callout.");
    expect(restoreEditState(state.saved).spec).toEqual(state.spec);
    expect(editSpec.annotations?.[0]).toMatchObject({ offset: startOffset });
  });
  it("accepts a title set and saves it alongside the callout", () => {
    const state = edit(title("Prices are easing"));
    expect(state.spec).toEqual({
      ...editSpec,
      chrome: { ...editSpec.chrome, title: { text: "Prices are easing" } },
    });
    expect(state.log).toEqual([{ id: 1, text: 'set /chrome/title {"text":"Prices are easing"}' }]);
    expect(state.status).toBe("Renamed the title.");
    expect(restoreEditState(state.saved).spec).toEqual(state.spec);
  });
  it.each([
    ["another path", { ops: [{ op: "set", path: "/chrome/subtitle", value: "Other" }] }],
    [
      "a forbidden path mixed into a move",
      {
        ops: [
          ...moveTransaction({ dx: 0, dy: 20 }).ops,
          { op: "set", path: "/encoding/y/axis/title", value: "Other" },
        ],
      },
    ],
    [
      "a title drag",
      { ops: [{ op: "set", path: "/chrome/title", value: { text: "Prices", offset: { dx: 5 } } }] },
    ],
    ["deleting", { ops: [{ op: "remove", path: "/annotations/0" }] }],
    [
      "adding",
      { ops: [{ op: "add", path: "/annotations/-", value: { type: "text", text: "Other" } }] },
    ],
    ["callout text", { ops: [{ op: "set", path: "/annotations/0/text", value: "Other" }] }],
    [
      "callout anchor",
      {
        ops: [
          { op: "set", path: "/annotations/0/anchor", value: "left" },
          ...moveTransaction({ dx: 1, dy: 1 }).ops.slice(1),
        ],
      },
    ],
    ["an out-of-range offset", moveTransaction({ dx: 301, dy: 0 })],
    [
      "an invalid offset",
      { ops: [{ op: "set", path: "/annotations/0/offset", value: { dx: "1", dy: 0 } }] },
    ],
    ["an empty transaction", { ops: [] }],
  ] satisfies [string, EditTransaction][])(
    "refuses %s with the spec and history unchanged",
    (_name, transaction) => {
      const state = edit(transaction);
      expect(state.spec).toEqual(editSpec);
      expect(state.undo).toEqual([]);
      expect(state.saved).toBeNull();
      expect(state.log.map((row) => row.text)).toEqual([expect.stringMatching(/^Refused:/)]);
      expect(state.ran).toBe("refused");
    },
  );
  it.each([
    ["", "empty title"],
    ["   ", "empty title"],
    ["W".repeat(61), "title exceeds 60 characters"],
  ])("refuses title %j with a reason row", (text, reason) => {
    expect(edit(title(text))).toEqual({
      ...initialEditState(),
      sequence: 1,
      log: [{ id: 1, text: `Refused: ${reason}` }],
      status: `Refused: ${reason}`,
      ran: "refused",
    });
  });
  it("refuses a stale precondition without committing any part of the move", () => {
    const transaction: EditTransaction = {
      ops: [
        {
          op: "set",
          path: "/annotations/0/offset",
          value: { dx: 1, dy: 2 },
          expect: { type: "text", text: "Other note" },
        },
      ],
    };
    const state = edit(transaction);
    expect(state.spec).toEqual(editSpec);
    expect(state.undo).toEqual([]);
    expect(state.status).toBe("Refused a stale or invalid edit.");
  });
  it("Undo restores each exact prior spec, logs the inverse and pops the stack", () => {
    const moved = edit(moveTransaction({ dx: -40.5, dy: 32.002 }));
    const renamed = reduceEdit(moved, { type: "edit", transaction: title("Prices") });
    const undoTitle = reduceEdit(renamed, { type: "undo" });
    expect(undoTitle.spec).toEqual(moved.spec);
    expect(undoTitle.undo).toEqual(moved.undo);
    expect(undoTitle.log[0]).toEqual({
      id: 3,
      text: `Undo: set /chrome/title ${JSON.stringify(editSpec.chrome?.title)}`,
    });
    expect(undoTitle.status).toBe("Undid the title change.");
    const undoMove = reduceEdit(undoTitle, { type: "undo" });
    expect(undoMove.spec).toEqual(editSpec);
    expect(undoMove.undo).toEqual([]);
    expect(undoMove.status).toBe("Undid the move.");
    expect(undoMove.log[0]?.text).toBe(
      `Undo: ${transactionLine(moved.undo[0]?.transaction ?? { ops: [] })}`,
    );
    expect(undoMove.saved).toBeNull();
    expect(restoreEditState(undoMove.saved)).toEqual(initialEditState());
  });
  it("empty Undo does nothing and Reset clears spec, stack, rows and saved fields", () => {
    expect(reduceEdit(initialEditState(), { type: "undo" })).toEqual(initialEditState());
    const changed = edit(title("Prices"));
    expect(reduceEdit(changed, { type: "reset" })).toEqual({
      ...initialEditState(),
      status: "Reset to the starting chart.",
    });
  });
  it("keeps only the four newest transaction rows", () => {
    let state = initialEditState();
    for (let dx = 1; dx <= 5; dx++)
      state = reduceEdit(state, { type: "edit", transaction: moveTransaction({ dx, dy: 0 }) });
    expect(state.log).toEqual(
      [5, 4, 3, 2].map((dx) => ({
        id: dx,
        text: `set /annotations/0/offset {"dx":${dx},"dy":0} +2 more`,
      })),
    );
  });
});

describe("saved edits", () => {
  it.each([
    null,
    "{",
    "null",
    "[]",
    "{}",
    '{"offset":{"dx":1,"dy":0}}',
    '{"offset":{"dx":301,"dy":0},"title":"Prices"}',
    '{"offset":{"dx":1,"dy":0},"title":""}',
    JSON.stringify({ offset: startOffset, title: "W".repeat(61) }),
    '{"offset":{"dx":"1","dy":0},"title":"Prices"}',
  ])("ignores malformed saved fields %s", (saved) => {
    expect(restoreEditState(saved)).toEqual(initialEditState());
  });
  it("restores both fields without inventing an Undo history or a transaction", () => {
    const saved = JSON.stringify({ offset: { dx: -20, dy: 90 }, title: "Prices" });
    expect(restoreEditState(saved)).toEqual({
      ...initialEditState(),
      spec: {
        ...editSpec,
        annotations: editSpec.annotations?.map((annotation, index) =>
          index === 0 ? { ...annotation, offset: { dx: -20, dy: 90 } } : annotation,
        ),
        chrome: { ...editSpec.chrome, title: { text: "Prices" } },
      },
      saved,
      status: "Restored this tab's saved edits.",
    });
  });
});

const wideTitle = "WWWW WWWW WWWW WWWW WWWW WWWW WWWW";
const titleRule = (width: number) => {
  const stageWidth = width >= 1024 ? (2 * (width - 64) - 32) / 3 : width - (width >= 640 ? 48 : 40);
  const layout = compileChart(
    { ...structuredClone(editSpec), watermark: false },
    {
      width: stageWidth,
      height: width < 640 ? 360 : 480,
      theme: chartTheme(false),
      measureText: heuristicMeasure,
    },
  );
  const title = layout.chrome.title;
  if (!title) throw new Error("The edit chart has no title geometry.");
  return (text: string) => titleFitsLines(text, title, heuristicMeasure);
};

describe("displayed transactions", () => {
  it("rounds nested numbers only for display and leaves the transaction unchanged", () => {
    const transaction = moveTransaction({ dx: 72.06, dy: 58.0012143353 });
    expect(transactionLine(transaction)).toBe(
      'set /annotations/0/offset {"dx":72.1,"dy":58} +2 more',
    );
    expect(transaction).toEqual(moveTransaction({ dx: 72.06, dy: 58.0012143353 }));
    expect(transactionLine(moveTransaction({ dx: -0.04, dy: -12.36 }))).toBe(
      'set /annotations/0/offset {"dx":0,"dy":-12.4} +2 more',
    );
  });
});

describe("title wrapping at the current width", () => {
  it.each([375, 768, 1024, 1440])(
    "accepts a title as long as the starting title at %dpx",
    (width) => {
      const fits = titleRule(width);
      const text = `${editSpec.chrome?.title}.`;
      const state = reduceEdit(
        initialEditState(),
        { type: "edit", transaction: title(text) },
        fits,
      );
      expect(state.spec).toEqual({ ...editSpec, chrome: { ...editSpec.chrome, title: { text } } });
      expect(state.log).toEqual([{ id: 1, text: `set /chrome/title ${JSON.stringify({ text })}` }]);
      expect(restoreEditState(state.saved, fits).spec).toEqual(state.spec);
    },
  );
  it.each([375, 768, 1024, 1440])(
    "accepts or refuses the same title according to its line count at %dpx",
    (width) => {
      const fits = titleRule(width);
      const state = reduceEdit(
        initialEditState(),
        { type: "edit", transaction: title(wideTitle) },
        fits,
      );
      if (width === 1440) {
        expect(state.spec.chrome?.title).toEqual({ text: wideTitle });
        expect(state.log).toEqual([
          { id: 1, text: `set /chrome/title ${JSON.stringify({ text: wideTitle })}` },
        ]);
      } else {
        expect(state).toEqual({
          ...initialEditState(),
          sequence: 1,
          status: "Refused: title adds a line at this width",
          ran: "refused",
          log: [{ id: 1, text: "Refused: title adds a line at this width" }],
        });
      }
      const offset = { dx: 72.01, dy: 58.002 };
      const saved = JSON.stringify({ offset, title: wideTitle });
      const restored = restoreEditState(saved, fits);
      const spec = specWithOffset(editSpec, offset);
      expect(restored).toEqual({
        ...initialEditState(),
        spec:
          width === 1440
            ? { ...spec, chrome: { ...spec.chrome, title: { text: wideTitle } } }
            : spec,
        saved,
        retainedTitle: width === 1440 ? null : wideTitle,
        status:
          width === 1440
            ? "Restored this tab's saved edits."
            : "Saved title does not fit this width.",
      });
    },
  );
  it("keeps a restored title during moves until the reader edits the title", () => {
    const offset = { dx: 72, dy: 58 };
    const saved = JSON.stringify({ offset, title: wideTitle });
    const restored = restoreEditState(saved, titleRule(375));
    const moved = reduceEdit(
      restored,
      {
        type: "edit",
        transaction: moveTransaction({ dx: 90, dy: 80 }),
      },
      titleRule(375),
    );
    expect(moved.saved).toBe(JSON.stringify({ offset: { dx: 90, dy: 80 }, title: wideTitle }));
    expect(restoreEditState(moved.saved, titleRule(1440)).spec).toEqual({
      ...specWithOffset(editSpec, { dx: 90, dy: 80 }),
      chrome: { ...editSpec.chrome, title: { text: wideTitle } },
    });
    const undone = reduceEdit(moved, { type: "undo" }, titleRule(375));
    expect(undone.saved).toBe(saved);
    const renamed = reduceEdit(
      moved,
      { type: "edit", transaction: title("Prices") },
      titleRule(375),
    );
    expect(renamed.saved).toBe(JSON.stringify({ offset: { dx: 90, dy: 80 }, title: "Prices" }));
    expect(restoreEditState(renamed.saved, titleRule(1440)).spec.chrome?.title).toEqual({
      text: "Prices",
    });
    const undoRename = reduceEdit(renamed, { type: "undo" }, titleRule(375));
    expect(undoRename.spec).toEqual(moved.spec);
    expect(undoRename.saved).toBe(moved.saved);
    expect(restoreEditState(undoRename.saved, titleRule(1440)).spec.chrome?.title).toEqual({
      text: wideTitle,
    });
  });

  it("accepts a 60-character title and explicit breaks when they fit", () => {
    const text = "i".repeat(60);
    expect(
      reduceEdit(initialEditState(), { type: "edit", transaction: title(text) }, titleRule(375))
        .spec.chrome?.title,
    ).toEqual({ text });
    const broken = reduceEdit(
      initialEditState(),
      { type: "edit", transaction: title("Prices\nare easing") },
      titleRule(375),
    );
    expect(broken.spec.chrome?.title).toEqual({ text: "Prices\nare easing" });
    expect(
      reduceEdit(
        initialEditState(),
        { type: "edit", transaction: title("Prices\nare easing") },
        titleRule(1440),
      ).status,
    ).toBe("Refused: title adds a line at this width");
  });
});
