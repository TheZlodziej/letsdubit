import { ConfirmDialog } from "./ConfirmDialog";

/** Asks whether to make a project's voices again now (DUB-102, Jakub, 23 Dec: "let the user decide"). With `onCancel`, `no`
 *  does something too (leaves the editor) and Escape or Close backs out. */
export function AskVoices({ no, onYes, onNo, onCancel }: { no: string; onYes: () => void; onNo: () => void; onCancel?: () => void }) {
  return (
    <ConfirmDialog kind="ask" title="Regenerate the voices?" yes="Regenerate voices" no={no} onYes={onYes} onNo={onNo} onCancel={onCancel}>
      The voices don't match the lines. The project can't be dubbed until they're regenerated, which can take a few minutes.
    </ConfirmDialog>
  );
}
