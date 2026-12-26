import { useCallback, useEffect, useState } from "react";
import { CopyButton } from "../../components/Field";
import type { ClipboardPort } from "../../ports";
import { bareAddress } from "../local-server/address";

type Said = (text: string, problem?: boolean) => void;

/** "Address copied" and the like, for the status bar: there for a few seconds. */
export function useSaid(): { text: string; problem: boolean; say: Said } {
  const [said, setSaid] = useState({ text: "", problem: false });
  const say = useCallback<Said>((text, problem = false) => setSaid({ text, problem }), []);
  useEffect(() => {
    if (!said.text) return;
    const t = setTimeout(() => setSaid({ text: "", problem: false }), 3000);
    return () => clearTimeout(t);
  }, [said]);
  return { ...said, say };
}

/** Copies, and says so or why not. */
export async function copyText(clipboard: ClipboardPort, text: string, done: string, say: Said) {
  try {
    await clipboard.write(text);
    say(done);
  } catch {
    say("Couldn't copy. Select it and copy it yourself.", true);
  }
}

/** A Local party's address, the same for its host and its players (DUB-159): click to copy, or the Copy button. */
export function PartyAddress({ address, clipboard, say }: { address: string; clipboard: ClipboardPort; say: Said }) {
  return (
    <>
      <span className="grow">
        <button type="button" className="party-address" aria-label={`${address}, click to copy`} title="Click to copy" onClick={() => void copyText(clipboard, address, "Address copied", say)}>{bareAddress(address)}</button>
      </span>
      <CopyButton className="btn sq" label="address" text={address} clipboard={clipboard} note={say} said="Address copied" />
    </>
  );
}
