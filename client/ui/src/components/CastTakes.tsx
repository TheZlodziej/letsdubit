// Who played whom, and how many takes each character took (Jakub, 17 Dec 23:54: "fun stats").
import type { Role } from "../ports";
import { ColourSquare } from "./Colour";
import { t } from "../language";

const takes = (n: number) => t("cast.takes", { n });

export function CastTakes({ roles }: { roles: Pick<Role, "name" | "colour" | "playedBy" | "takes">[] }) {
  return (
    <section className="part part-cast">
      <h2 className="h2">{t("common.cast")}</h2>
      <ul aria-label={t("common.cast")} className="cast">
        {roles.map((r) => (
          <li key={r.name}>
            <ColourSquare colour={r.colour} />
            <span className="b cut">{r.name}</span>
            <span className="cut">{r.playedBy ?? t("common.original_voice")}</span>
            <span className="lbl mono c-num">{r.playedBy ? takes(r.takes ?? 0) : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
