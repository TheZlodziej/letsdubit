import { useEffect, useRef, useState } from "react";
import { useNotify } from "../notifications/NotifyContext";
import type { SpeechModelState, SpeechPort } from "../../ports";
import { t, reason } from "../../language";

/** The models and their download, for the screen that shows them. `failed` is why a download stopped, "" otherwise. */
export function useModels(speech: SpeechPort | undefined, onReady?: () => void) {
  const [state, setState] = useState<SpeechModelState | null>(null);
  const [run, setRun] = useState(() => speech?.running() ?? null);
  const [failed, setFailed] = useState("");
  /** What else went wrong: the models can't be read or removed. */
  const [error, setError] = useState("");
  const reload = async () => { if (speech) setState(await speech.model()); };
  // A download goes on when you open another screen: a notification says how it ended.
  const notify = useNotify();
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const clear = () => { setFailed(""); setError(""); };
  const download = async () => {
    if (!speech) return;
    clear();
    try {
      if (!speech.running()) setRun({ percent: 0, files: {} });
      await speech.download(setRun);
      // Closed meanwhile: what waited for them isn't wanted any more.
      if (here.current) onReady?.();
      notify({ kind: "ok", title: t("models.downloaded"), key: "models", to: "models" }, here.current);
    } catch (e) {
      if (String(e) === "Stopped") return;
      const why = t("models.failed", { reason: reason(e) });
      setFailed(why);
      notify({ kind: "err", title: why, text: t("models.press_download"), key: "models", to: "models" }, here.current);
    } finally {
      setRun(null);
      try { await reload(); } catch { /* keep what's shown */ }
    }
  };
  const remove = async () => {
    if (!speech) return;
    clear();
    try { await speech.remove(); } catch (e) { setError(t("models.remove_failed", { reason: reason(e) })); }
    try { await reload(); } catch { /* keep what's shown */ }
  };
  useEffect(() => {
    if (!speech) return;
    let live = true;
    speech.model().then((m) => live && setState(m), (e) => live && setError(t("models.read_failed", { reason: reason(e) })));
    // A download started on another screen (or before leaving this one) is still running.
    if (speech.running()) void download();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech]);

  // The files download at the same time and each status shows its own percent, then Ready once its file is here
  // (Jakub, 20 Dec 20:15: "I thought it would update it live (either percentage of each or update to ready once it
  // downloads"; 20:19: "why arent they downloading asynchronously???"): what's here is asked again when a file is done.
  const landed = run ? Object.values(run.files).filter((p) => p === 100).length : 0;
  useEffect(() => {
    if (landed) reload().catch(() => { /* keep what's shown */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landed]);

  return { state, run, failed, error, download, remove };
}

export type Models = ReturnType<typeof useModels>;
