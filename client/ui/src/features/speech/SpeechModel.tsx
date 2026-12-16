import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useEffect, useState } from "react";
import { Icon } from "../../components/Icon";
import type { SpeechPort } from "../../ports";

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;

/** The lines recognition model: Download (with progress and Stop) until it's here. */
export function SpeechModel({ speech, onReady }: { speech: SpeechPort; onReady?: () => void }) {
  const [model, setModel] = useState<{ ready: boolean; bytes: number } | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const remove = async () => {
    setAsking(false);
    setError("");
    try {
      await speech.remove();
      setModel(await speech.model());
    } catch (e) {
      setError(String(e));
    }
  };
  const download = async () => {
    setError("");
    setPercent(speech.running() ?? 0);
    try {
      await speech.download(setPercent);
      setModel((m) => (m ? { ...m, ready: true } : m));
      onReady?.();
    } catch (e) {
      if (String(e) !== "Stopped") setError(`The download stopped: ${String(e)}. Press Download to try again.`);
    } finally {
      setPercent(null);
    }
  };
  useEffect(() => {
    let live = true;
    speech.model().then((m) => live && setModel(m), (e) => live && setError(String(e)));
    // A download started on another screen (or before leaving this one) is still running.
    if (speech.running() !== null) void download();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech]);
  return (
    <div data-speech-model style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span className="ilb" style={{ margin: 0 }}>Lines recognition model</span>
      {!model ? <span className="lbl">{error ? "" : "Checking…"}</span> : model.ready ? (
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="lbl" style={{ flex: 1 }}>Downloaded ({mb(model.bytes)})</span>
          <button type="button" className="btn" onClick={() => setAsking(true)}><Icon name="trash" />Remove</button>
        </span>
      ) : percent === null ? (
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="lbl" style={{ flex: 1 }}>Needed to find the lines in a new project ({mb(model.bytes)})</span>
          <button type="button" className="btn pri" onClick={() => void download()}>Download</button>
        </span>
      ) : (
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="mono lbl" data-percent style={{ width: 40 }}>{percent}%</span>
          <progress max={100} value={percent} aria-label="Downloading the lines recognition model" style={{ flex: 1 }} />
          <button type="button" className="tp" aria-label="Stop the download" title="Stop" onClick={() => speech.stop()}><Icon name="close" /></button>
        </span>
      )}
      {error && <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>}
      {asking && model && (
        <ConfirmDialog title="Remove the lines recognition model?" yes="Remove model" no="Cancel" onYes={() => void remove()} onNo={() => setAsking(false)}>
          {`It frees ${mb(model.bytes)}. New projects can't find their lines until you download it again.`}
        </ConfirmDialog>
      )}
    </div>
  );
}
