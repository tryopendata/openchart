/** Renders the transactions received by the page and the handler code. */

import type { ReactNode } from "react";
import type { EditState } from "./edit-state";

export type EditReadoutProps = {
  howTo: string;
  liveRow: string | null;
  state: EditState;
  resettable: boolean;
  busy: boolean;
  storageAvailable: boolean;
  demoControl?: ReactNode;
  onReset: () => void;
  onUndo: () => void;
};
const HANDLER = [
  { text: "onEdit(transaction) {", run: null },
  { text: "  if (!accept(transaction)) return;", run: "guard" },
  { text: "  const result = applyEditTransaction(spec, transaction);", run: "apply" },
  { text: "  if (!result.ok) return;", run: "apply" },
  { text: "  spec = result.spec;", run: "accepted" },
  { text: "  undoStack.push(result.inverse);", run: "inverse" },
  { text: "  chart.update(spec);", run: "accepted" },
  { text: "  save(spec);", run: "accepted" },
  { text: "}", run: null },
];
export function EditReadout({
  howTo,
  liveRow,
  state,
  resettable,
  busy,
  storageAvailable,
  onReset,
  onUndo,
  demoControl,
}: EditReadoutProps) {
  return (
    <div className="edit-readout">
      <div className="edit-column-head">
        <p className="edit-spec-label">Transactions</p>
        <div className="edit-controls">
          <span className="edit-demo-slot">{demoControl}</span>
          <button
            type="button"
            className="btn edit-undo"
            disabled={busy || !state.undo.length}
            onClick={onUndo}
          >
            Undo
          </button>
          <button
            type="button"
            className="btn edit-reset"
            disabled={!resettable || busy}
            onClick={onReset}
          >
            Reset
          </button>
        </div>
      </div>
      <ol className="edit-log" aria-label="Edit transactions">
        {liveRow && (
          <li key="live" data-edit-preview>
            {liveRow}
          </li>
        )}
        {state.log.slice(0, liveRow ? 3 : 4).map((row) => (
          <li key={row.id}>{row.text}</li>
        ))}
        {!liveRow && !state.log.length && <li className="text-muted">Edits appear here</li>}
      </ol>
      <p className="edit-status" aria-live="polite" aria-busy={busy}>
        {busy ? "Moving the callout…" : state.status}
      </p>
      <details className="edit-handler">
        <summary>View the onEdit handler</summary>
        <pre className="edit-spec" key={state.sequence}>
          <code>
            {HANDLER.map((line) => (
              <span
                key={line.text}
                data-edit-ran={
                  state.ran &&
                  line.run &&
                  ((line.run === "guard" && state.ran !== "undo") ||
                    state.ran === "accepted" ||
                    (state.ran === "undo" && line.run !== "guard" && line.run !== "inverse"))
                    ? ""
                    : undefined
                }
              >
                {line.text}
                {"\n"}
              </span>
            ))}
          </code>
        </pre>
      </details>
      <p
        className="edit-saved"
        data-edit-saved={state.saved !== null && storageAvailable ? "" : undefined}
      >
        Saved to this tab's session storage by the handler above. Reload to see it kept.
      </p>
      <p className="edit-how-to">{howTo}</p>
    </div>
  );
}
