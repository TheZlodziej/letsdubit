import { t } from "../language";
/** A character's colour in a table: a 14 px square. */
export function ColourSquare({ colour }: { colour: string }) {
  return <span role="img" className="colour" style={{ background: colour }} aria-label={t("common.colour_of", { colour })} />;
}
