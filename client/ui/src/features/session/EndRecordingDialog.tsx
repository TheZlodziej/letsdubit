import { ConfirmDialog } from "../../components/ConfirmDialog";

interface Props {
  /** Lines without a take. */
  left: number;
  /** Asked by Export, which ends the recording too (DUB-119). */
  exporting?: boolean;
  onYes: () => void;
  onNo: () => void;
}

/** Asked before recording ends for everyone, on Progress and by Export. */
export function EndRecordingDialog({ left, exporting = false, onYes, onNo }: Props) {
  const lines = left === 0 ? "" : left === 1 ? "1 line has no take yet. It keeps the original voice." : `${left} lines have no take yet. They keep the original voice.`;
  return (
    <ConfirmDialog kind="ask" title="End recording?" yes="End recording" no="Keep recording" onYes={onYes} onNo={onNo}>
      {[exporting && "Exporting ends the recording for everyone.", lines].filter(Boolean).join(" ")}
    </ConfirmDialog>
  );
}
