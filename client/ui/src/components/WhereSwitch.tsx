export type Where = "online" | "local";

/** Online or Local: on Host a party, Join a party and the web version's Join a party. */
export function WhereSwitch({ label, value, onChange }: { label: string; value: Where; onChange: (w: Where) => void }) {
  return (
    <span role="radiogroup" aria-label={label} className="seg">
      {([["online", "Online"], ["local", "Local"]] as const).map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={id === value} onClick={() => onChange(id)}>{text}</button>
      ))}
    </span>
  );
}
