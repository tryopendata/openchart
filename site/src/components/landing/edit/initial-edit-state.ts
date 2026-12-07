/** Creates the starting edit state without loading the transaction engine. */
import { editSpec } from "./edit-spec";
import type { EditState } from "./edit-state";

export function initialEditState(): EditState {
  return {
    spec: editSpec,
    undo: [],
    log: [],
    sequence: 0,
    status: "",
    ran: null,
    saved: null,
    retainedTitle: null,
  };
}
