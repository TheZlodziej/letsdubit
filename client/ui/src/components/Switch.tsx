/** On or off, with its name before it. */
export function Switch({ label, on, onChange, title, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; title?: string; disabled?: boolean }) {
  return (
    <label className="switch-row" title={title}>
      {label}
      <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!on)}><span /></button>
    </label>
  );
}
