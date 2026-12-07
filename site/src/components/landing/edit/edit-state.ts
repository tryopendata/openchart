/** Applies the demo's edit policy and keeps the inverse history with the saved fields. */
import {
  applyEditTransaction,
  type ChartSpec,
  type EditTransaction,
} from "@opendata-ai/openchart-core";
import { type Offset, specWithOffset } from "./callout-offset";
import { initialEditState } from "./initial-edit-state";

export { initialEditState } from "./initial-edit-state";

import { editSpec, startOffset } from "./edit-spec";

export const MAX_TITLE_LENGTH = 60;
const acceptsTitle = (_title: string) => true;
export const STORAGE_KEY = "openchart:landing-edit:v1";
const OFFSET_PATH = "/annotations/0/offset";
const TITLE_PATH = "/chrome/title";
const START_TITLE = editSpec.chrome?.title;

export type EditState = {
  spec: ChartSpec;
  undo: { transaction: EditTransaction; kind: "move" | "title"; retainedTitle: string | null }[];
  log: { id: number; text: string }[];
  sequence: number;
  status: string;
  ran: "accepted" | "refused" | "undo" | null;
  saved: string | null;
  retainedTitle: string | null;
};
export type EditAction =
  | { type: "edit"; transaction: EditTransaction }
  | { type: "undo" }
  | { type: "reset" };

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function validOffset(value: unknown): value is Offset {
  return (
    object(value) &&
    Object.keys(value).length === 2 &&
    typeof value.dx === "number" &&
    typeof value.dy === "number" &&
    Number.isFinite(value.dx) &&
    Number.isFinite(value.dy) &&
    Math.abs(value.dx) <= 300 &&
    Math.abs(value.dy) <= 300
  );
}
function titleError(title: unknown, fitsTitle: (text: string) => boolean): string | null {
  if (typeof title !== "string") return "invalid title";
  if (!title.trim()) return "empty title";
  if (title.length > MAX_TITLE_LENGTH) return `title exceeds ${MAX_TITLE_LENGTH} characters`;
  if (!fitsTitle(title)) return "title adds a line at this width";
  return null;
}

/** Build the row from the received transaction, keeping a gesture's companion ops together. */
export function transactionLine(transaction: EditTransaction): string {
  const primary = transaction.ops.find((op) => op.path === OFFSET_PATH) ?? transaction.ops[0];
  if (!primary) return "Refused: empty transaction";
  return `${primary.op} ${primary.path}${"value" in primary ? ` ${JSON.stringify(primary.value, (_key, value: unknown) => (typeof value === "number" ? Math.round(value * 10) / 10 || 0 : value))}` : ""}${transaction.ops.length > 1 ? ` +${transaction.ops.length - 1} more` : ""}`;
}

/** A self-play commit has the same three operations and precondition as the library's drag. */
export function moveTransaction(offset: Offset): EditTransaction {
  const callout = editSpec.annotations?.[0];
  if (callout?.type !== "text")
    throw new Error("The edit demo requires a text callout at index 0.");
  const expect = { type: callout.type, text: callout.text };
  return {
    ops: [
      { op: "set", path: "/annotations/0/anchor", value: "right", expect },
      { op: "set", path: OFFSET_PATH, value: offset, expect },
      { op: "set", path: "/annotations/0/responsive", value: false, expect },
    ],
  };
}

function refusal(
  transaction: EditTransaction,
  fitsTitle: (text: string) => boolean,
): string | null {
  if (!transaction.ops.length) return "empty transaction";
  const title = transaction.ops.length === 1 && transaction.ops[0]?.path === TITLE_PATH;
  if (title) {
    const op = transaction.ops[0];
    if (
      op?.op !== "set" ||
      !object(op.value) ||
      Object.keys(op.value).some((key) => key !== "text")
    )
      return "only the title text is editable";
    return titleError(op.value.text, fitsTitle);
  }
  if (!transaction.ops.some((op) => op.path === OFFSET_PATH))
    return "only the callout and title text are editable";
  for (const op of transaction.ops) {
    if (op.op !== "set") return "only the callout and title text are editable";
    if (op.path === OFFSET_PATH && validOffset(op.value)) continue;
    if (op.path === "/annotations/0/anchor" && op.value === "right") continue;
    if (op.path === "/annotations/0/responsive" && op.value === false) continue;
    return "only a callout move within 300px is accepted";
  }
  return null;
}
function addRow(state: EditState, text: string, status: string, ran: EditState["ran"]): EditState {
  const sequence = state.sequence + 1;
  return {
    ...state,
    sequence,
    log: [{ id: sequence, text }, ...state.log].slice(0, 4),
    status,
    ran,
  };
}
function savedFields(spec: ChartSpec, retainedTitle: string | null): string | null {
  const title = spec.chrome?.title;
  const text = retainedTitle ?? (typeof title === "string" ? title : title?.text);
  const offset = currentOffset(spec);
  if (text === START_TITLE && offset.dx === startOffset.dx && offset.dy === startOffset.dy)
    return null;
  return JSON.stringify({ offset, title: text });
}

export function reduceEdit(
  state: EditState,
  action: EditAction,
  fitsTitle = acceptsTitle,
): EditState {
  if (action.type === "reset")
    return { ...initialEditState(), status: "Reset to the starting chart." };
  const entry = state.undo.at(-1);
  if (action.type === "undo" && !entry) return state;
  const transaction = action.type === "edit" ? action.transaction : entry?.transaction;
  if (!transaction) return state;
  const reason = action.type === "edit" ? refusal(transaction, fitsTitle) : null;
  if (reason) return addRow(state, `Refused: ${reason}`, `Refused: ${reason}`, "refused");
  const result = applyEditTransaction(state.spec, transaction);
  if (!result.ok)
    return addRow(
      state,
      `Refused: ${result.error.reason}`,
      "Refused a stale or invalid edit.",
      "refused",
    );
  const kind =
    action.type === "undo"
      ? entry?.kind
      : transaction.ops[0]?.path === TITLE_PATH
        ? "title"
        : "move";
  const status =
    action.type === "undo"
      ? kind === "title"
        ? "Undid the title change."
        : "Undid the move."
      : kind === "title"
        ? "Renamed the title."
        : "Moved the callout.";
  const retainedTitle =
    action.type === "undo"
      ? (entry?.retainedTitle ?? null)
      : kind === "title"
        ? null
        : state.retainedTitle;
  return addRow(
    {
      ...state,
      spec: result.spec,
      retainedTitle,
      saved: savedFields(result.spec, retainedTitle),
      undo:
        action.type === "undo"
          ? state.undo.slice(0, -1)
          : [
              ...state.undo,
              {
                transaction: result.inverse,
                kind: kind === "title" ? "title" : "move",
                retainedTitle: state.retainedTitle,
              },
            ],
    },
    `${action.type === "undo" ? "Undo: " : ""}${transactionLine(transaction)}`,
    status,
    action.type === "undo" ? "undo" : "accepted",
  );
}

/** Restores the starting spec when either saved field is invalid. */
export function restoreEditState(saved: string | null, fitsTitle = acceptsTitle): EditState {
  const initial = initialEditState();
  if (saved === null) return initial;
  let value: unknown;
  try {
    value = JSON.parse(saved);
  } catch {
    return initial;
  }
  if (
    !object(value) ||
    Object.keys(value).length !== 2 ||
    !validOffset(value.offset) ||
    titleError(value.title, acceptsTitle)
  )
    return initial;
  const spec = specWithOffset(editSpec, value.offset);
  const fits = fitsTitle(String(value.title));
  if (savedFields(spec, String(value.title)) === null) return initial;
  return {
    ...initial,
    spec: {
      ...spec,
      chrome: {
        ...spec.chrome,
        title: !fits || value.title === START_TITLE ? START_TITLE : { text: String(value.title) },
      },
    },
    saved,
    retainedTitle: fits ? null : String(value.title),
    status: fits ? "Restored this tab's saved edits." : "Saved title does not fit this width.",
  };
}

export function currentOffset(spec: ChartSpec): Offset {
  const annotation = spec.annotations?.[0];
  return annotation?.type === "text"
    ? { dx: annotation.offset?.dx ?? startOffset.dx, dy: annotation.offset?.dy ?? startOffset.dy }
    : startOffset;
}
