import { Icon } from "./Icon";
import { t } from "../language";
export type Where = "online" | "local";

/** Online or Local: on Host a party, Join a party and the web version's Join a party. */
export function WhereSwitch({ label, value, onChange, icons = false }: { label: string; value: Where; onChange: (w: Where) => void; /** On a phone. */ icons?: boolean }) {
  return (
    <span role="radiogroup" aria-label={label} className="seg">
      {([["online", t("where.online")], ["local", t("where.local")]] as const).map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={id === value} onClick={() => onChange(id)}>{icons && <Icon name={id === "online" ? "browser" : "desktop"} size={18} />}{text}</button>
      ))}
    </span>
  );
}
