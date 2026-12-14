import { ConfirmDialog } from "../../components/ConfirmDialog";

/** Asked when you leave Settings with changes you have not saved. */
export function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <ConfirmDialog title="Leave without saving?" yes="Leave without saving" no="Keep editing" onYes={onLeave} onNo={onStay}>
      Your changes to Settings will be lost.
    </ConfirmDialog>
  );
}
