import { ConfirmDialog } from "../../components/ConfirmDialog";

/** Asked when you leave Settings or the line editor with changes you have not saved. */
export function LeaveDialog({ onStay, onLeave, onSave }: { onStay: () => void; onLeave: () => void; onSave: () => void }) {
  return (
    <ConfirmDialog kind="warn" title="Leave without saving?" yes="Leave without saving" no="Keep editing" onYes={onLeave} onNo={onStay} save={onSave} wide>
      Your unsaved changes will be lost.
    </ConfirmDialog>
  );
}
