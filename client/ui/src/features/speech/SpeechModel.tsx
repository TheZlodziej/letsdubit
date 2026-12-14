import { useEffect, useState } from "react";
import type { SpeechPort } from "../../ports";

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;

/** The speech model: its size, Download (with progress and Stop), then Ready. */
export function SpeechModel({ speech, onReady }: { speech: SpeechPort; onReady?: () => void }) {
  const [model, setModel] = useState<{ ready: boolean; bytes: number } | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    speech.model().then((m) => live && setModel(m), (e) => live && setError(String(e)));
    return () => { live = false; };
  }, [speech]);
  const download = async () => {
    setError("");
    setPercent(0);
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
  return (
    <div data-speech-model style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span className="ilb" style={{ margin: 0 }}>Model</span>
      <span className="lbl">Whisper large-v3-turbo, for writing down what is said, and a voice model for telling voices apart.</span>
      {!model ? <span className="lbl">{error ? "" : "Checking…"}</span> : model.ready ? (
        <span role="status" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--ok)" }} />Ready
        </span>
      ) : percent === null ? (
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span role="status" style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--warn)" }} />Not downloaded ({mb(model.bytes)})
          </span>
          <button type="button" className="btn pri" onClick={() => void download()}>Download</button>
        </span>
      ) : (
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <progress max={100} value={percent} aria-label="Downloading the speech model" style={{ flex: 1 }} />
          <span className="mono lbl" style={{ width: 40, textAlign: "right" }}>{percent}%</span>
          <button type="button" className="btn" onClick={() => speech.stop()}>Stop</button>
        </span>
      )}
      {error && <span role="alert" className="err" style={{ margin: 0 }}>{error}</span>}
    </div>
  );
}
