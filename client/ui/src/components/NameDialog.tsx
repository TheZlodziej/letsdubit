import { useEffect, useRef, useState } from "react";

/** Asks for a name. `save` rejects with a message to show (for example "Type a name"). */
export function NameDialog({ title, label, value, yes, save, onClose }: {
  title: string; label: string; value: string; yes: string; save: (name: string) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.select();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await save(name); onClose(); } catch (err) { setError(String(err)); } finally { setBusy(false); }
  };
  return (
    <div className="overlay">
      <form role="dialog" aria-modal="true" aria-labelledby="name-h" className="dialog" onSubmit={(e) => void submit(e)}>
        <h2 id="name-h" className="dialog-h">{title}</h2>
        <div className="dialog-f">
          <label className="ilb" htmlFor="name-f">{label}</label>
          <input id="name-f" ref={field} className="fld" value={name} maxLength={80} aria-invalid={error ? true : undefined}
            aria-describedby={error ? "name-e" : undefined} onChange={(e) => { setName(e.target.value); setError(""); }} />
          {error && <span id="name-e" className="err">{error}</span>}
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn pri" disabled={busy || !name.trim()}>{yes}</button>
        </div>
      </form>
    </div>
  );
}
