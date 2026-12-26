import { ConfirmDialog } from "../../components/ConfirmDialog";

/** Asked before a player is removed, in the lobby (DUB-85) and on Local server (DUB-138). */
export function RemovePlayerDialog({ name, plays, onYes, onNo }: { name: string; /** They have a character. */ plays: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <ConfirmDialog kind="warn" title={["Remove ", name, " from the party?"]} yes="Remove player" no="Cancel" onYes={onYes} onNo={onNo}>
      {name} will have to join again to come back.
      {plays && ` ${name}'s characters go back to the original voice.`}
    </ConfirmDialog>
  );
}
