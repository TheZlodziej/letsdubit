import { ConfirmDialog } from "./ConfirmDialog";

/** Asks whether to make a project's voices again now (DUB-102, Jakub, 23 Dec: "let the user decide"). */
export function AskVoices({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <ConfirmDialog kind="ask" title="Regenerate the voices?" yes="Regenerate voices" no="Not now" onYes={onYes} onNo={onNo}>
      The voices don't match the lines. The project can't be dubbed until they're regenerated, which can take a few minutes.
    </ConfirmDialog>
  );
}
