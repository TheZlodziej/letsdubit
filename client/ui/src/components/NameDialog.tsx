import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "./Dialog";
import { Field } from "./Field";
import { projectNameProblem } from "../features/profile/rules";
import { t, reason } from "../language";

/** Asks for a name. `save` rejects with the reason when it can't be used. */
export function NameDialog({ title, label, value, yes, save, onClose }: {
  title: string; label: string; value: string; yes: string; save: (name: string) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(value);
  const [refused, setRefused] = useState("");
  const error = refused || projectNameProblem(name);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await save(name); onClose(); } catch (err) { setRefused(t("common.cant_rename", { reason: reason(err) })); } finally { setBusy(false); }
  };
  const type = (v: string) => { setName(v); setRefused(""); };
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
        <button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
        <button type="submit" className="btn pri" disabled={busy || !name.trim() || !!projectNameProblem(name)}>{yes}</button>
      </>} />
  );
}
