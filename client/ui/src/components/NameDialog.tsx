import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "./Dialog";
import { Field } from "./Field";

/** Asks for a name. `save` rejects with a message to show (for example "Type a name"). */
export function NameDialog({ title, label, value, yes, save, onClose }: {
  title: string; label: string; value: string; yes: string; save: (name: string) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await save(name); onClose(); } catch (err) { setError(String(err)); } finally { setBusy(false); }
  };
  const type = (v: string) => { setName(v); setError(""); };
  return (
    <Dialog kind={{ icon: "rename" }} title={title} onClose={onClose} onSubmit={(e) => void submit(e)}
      extra={
        <div className="dialog-f">
          <label className="ilb" htmlFor="name-f">{label}</label>
          <Field id="name-f" inputRef={field} value={name} maxLength={80} aria-invalid={error ? true : undefined}
            aria-describedby={error ? "name-e" : undefined} onChange={(e) => type(e.target.value)} onClear={() => type("")} />
          {error && <span id="name-e" className="err">{error}</span>}
        </div>}
      actions={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn pri" disabled={busy || !name.trim()}>{yes}</button>
      </>} />
  );
}
