import { ConfirmDialog } from "../../components/ConfirmDialog";

interface Props {
  /** Lines without a take. */
  left: number;
  /** What was pressed, when it isn't End recording but ends it too: Export (DUB-119), Finish early (DUB-134). */
  by?: "Exporting" | "Finishing early";
  onYes: () => void;
  onNo: () => void;
}

/** Asked before recording ends for everyone, on Progress and by what else ends it. */
export function EndRecordingDialog({ left, by, onYes, onNo }: Props) {
  const lines = left === 0 ? "" : left === 1 ? "1 line has no take yet. It keeps the original voice." : `${left} lines have no take yet. They keep the original voice.`;
  return (
    <ConfirmDialog kind="ask" title="End recording?" yes="End recording" no="Keep recording" onYes={onYes} onNo={onNo}>
      {[by && `${by} ends the recording for everyone.`, lines].filter(Boolean).join(" ")}
    </ConfirmDialog>
  );
}
