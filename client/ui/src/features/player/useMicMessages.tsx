import { useEffect, useState, type ReactNode } from "react";
import type { Browser } from "../../ports";
import { Dialog } from "../../components/Dialog";
import { errors, message, type Message } from "../../components/StatusBar";
import { copyText, useSaid } from "../lobby/PartyAddress";
import type { PageLink } from "../join/partyLink";
import { t } from "../../language";
import { MIC_STEPS } from "./MicPanel";
import type { Mic } from "./useMic";

/** What there is to say about a microphone. */
export interface MicNow { state: Mic["state"]; /** None in the desktop app. */ browser?: Browser; /** The picked one isn't connected. */ away: { name: string } | null; retry: () => void }

/** A browser that is allowed already answers sooner than this. */
const ASKING_MS = 600;

const BLOCKED: Record<Browser, string> = { safari: "mic.blocked_safari", firefox: "mic.blocked_firefox", other: "mic.blocked_other" };

/** What is wrong with the microphone and what to do, the same in the lobby and in Record (DUB-221). On a phone how to allow
 *  it is in the message; `wide`: in a small window, `dialog`. */
export function useMicMessages({ state, browser, away, retry }: MicNow, { link, wide = false }: { /** The party's, for a browser that can't record. */ link?: PageLink; wide?: boolean } = {}): { messages: (Message | null)[]; asking: boolean; dialog: ReactNode } {
  const [asking, setAsking] = useState(false);
  const waits = state === "asking" && !!browser;
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => setAsking(true), ASKING_MS);
    return () => { clearTimeout(timer); setAsking(false); };
  }, [waits]);
  const [how, setHow] = useState(false);
  const copied = useSaid();
  const again = { label: t("common.try_again"), icon: "retry", run: retry } as const;
  const messages = (() => {
    if (state === "asking") return [asking ? message("work", t("mic.asking_allow")) : null];
    if (state === "blocked") return [{
      kind: "err" as const, text: browser && !wide ? t(BLOCKED[browser]) : t("record.mic_blocked"), action: again,
      extra: wide && browser && <button type="button" className="tb" onClick={() => setHow(true)}>{t("mic.how")}</button>,
    }];
    if (state === "missing") return [{ kind: "err" as const, text: t("record.no_mic"), action: again }];
    if (state === "unsupported") return [{
      kind: "err" as const, text: t("mic.unsupported"),
      action: link && { label: t("mic.copy_link"), icon: "copy" as const, run: () => void copyText(link.clipboard, link.url, t("common.link_copied"), copied.say) },
    }];
    return [message("warn", away && (away.name ? t("mic.away", { name: away.name }) : t("mic.away_unnamed")))];
  })();
  return {
    asking,
    messages: [...messages, ...(copied.problem ? errors(copied.text) : [message("ok", copied.text)])],
    dialog: how && state === "blocked" && browser && (
      <Dialog kind="ask" title={t("mic.allow")} onClose={() => setHow(false)}
        actions={<button type="button" className="btn pri" onClick={() => { setHow(false); retry(); }}>{t("common.try_again")}</button>}>
        {t(MIC_STEPS[browser])}
      </Dialog>
    ),
  };
}
