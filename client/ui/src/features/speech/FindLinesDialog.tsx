import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import type { FindStep, Script, SpeechPort } from "../../ports";
import { SpeechModel } from "./SpeechModel";

const STEPS: [FindStep, string][] = [
  ["sound", "Get the sound"],
  ["words", "Write down what is said"],
  ["voices", "Tell the voices apart"],
  ["group", "Group lines into characters"],
];
const LANGUAGES: [string, string][] = [["", "Detect automatically"], ["en", "English"], ["pl", "Polish"], ["de", "German"], ["es", "Spanish"], ["fr", "French"], ["it", "Italian"], ["pt", "Portuguese"], ["uk", "Ukrainian"], ["ja", "Japanese"]];

/**
 * Find lines (canvas: Finding characters): hints, then the steps with progress.
 * The result replaces the editor's draft; nothing is saved until Save.
 */
export function FindLinesDialog({ speech, projectId, lineCount, onDone, onClose }: {
  speech: SpeechPort; projectId: string; lineCount: number; onDone: (s: Script) => void; onClose: () => void;
}) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [characters, setCharacters] = useState("");
  const [language, setLanguage] = useState("");
  const [at, setAt] = useState<{ step: FindStep; percent: number } | null>(null);
  const [error, setError] = useState("");
  const running = at !== null;
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { speech.model().then((m) => setReady(m.ready), (e) => setError(String(e))); }, [speech]);
  useEffect(() => { first.current?.focus(); }, [ready]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !running) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [running, onClose]);

  const start = async () => {
    setError("");
    setAt({ step: "sound", percent: 0 });
    try {
      const s = await speech.find(projectId, { characters: characters ? Number(characters) : null, language: language || null }, (step, percent) => setAt({ step, percent }));
      onDone(s);
    } catch (e) {
      if (String(e) !== "Stopped") setError(String(e));
      setAt(null);
    }
  };
  const now = at ? STEPS.findIndex(([s]) => s === at.step) : -1;

  return (
    <div className="overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="find-h" className="dialog" style={{ width: "min(480px, calc(100vw - 32px))" }}>
        <h2 id="find-h" className="dialog-h">Find lines</h2>
        <p className="dialog-p" style={{ marginBottom: 16 }}>
          Writes down what is said, tells the voices apart and makes a character for each voice.
          {lineCount > 0 && ` This replaces the ${lineCount} ${lineCount === 1 ? "line" : "lines"} you have; Discard brings them back until you save.`}
        </p>
        {ready === false && (
          <div style={{ marginBottom: 16 }}><SpeechModel speech={speech} onReady={() => setReady(true)} /></div>
        )}
        {ready && !running && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 20 }}>
            <div>
              <label className="ilb" htmlFor="find-chars">Characters</label>
              <select id="find-chars" ref={first} className="fld" value={characters} onChange={(e) => setCharacters(e.target.value)}>
                <option value="">Detect automatically</option>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Exactly {n}</option>)}
              </select>
            </div>
            <div>
              <label className="ilb" htmlFor="find-lang">Spoken language</label>
              <select id="find-lang" className="fld" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
        )}
        {running && (
          <ol aria-label="Steps" style={{ listStyle: "none", margin: "0 0 20px", padding: 0 }}>
            {STEPS.map(([id, label], i) => {
              const state = i < now ? "done" : i === now ? "now" : "todo";
              return (
                <li key={id} data-step={id} data-state={state} style={{ display: "grid", gridTemplateColumns: "24px 1fr 110px", alignItems: "center", gap: 8, minHeight: 34, color: state === "todo" ? "var(--muted)" : undefined }}>
                  <span style={{ display: "inline-flex", color: state === "done" ? "var(--ok)" : "var(--primary)" }}>
                    {state === "done" ? <Icon name="check" /> : state === "now" ? <span className="spin-dot" aria-hidden="true" /> : <span aria-hidden="true" className="todo-dot" />}
                  </span>
                  <span style={{ fontWeight: state === "now" ? 600 : 400 }}>{label}</span>
                  {state === "now" && <progress max={100} value={at!.percent} aria-label={label} style={{ width: "100%" }} />}
                </li>
              );
            })}
          </ol>
        )}
        {error && <p role="alert" className="err" style={{ margin: "0 0 16px" }}>{error}</p>}
        <div className="dialog-actions">
          {running
            ? <button type="button" className="btn" onClick={() => speech.stop()}>Stop</button>
            : <>
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
              <button type="button" className="btn pri" disabled={!ready} onClick={() => void start()}>Find lines</button>
            </>}
        </div>
      </div>
    </div>
  );
}
