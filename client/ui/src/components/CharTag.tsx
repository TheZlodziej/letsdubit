import { t } from "../language";
/**
 * A character named in a dialog: its colour square and name in a chip, so it reads as a role
 * (Jakub, 17 Dec 12:33 and 12:40). Unassigned is one too, in grey.
 */
export function CharTag({ name, colour, role }: { name: string; colour: string; role?: "unassigned" }) {
  return (
    <span className="role-tag" data-role={role}>
      <span aria-hidden="true" className="menu-swatch" style={{ background: colour }} />{name}
    </span>
  );
}

export function RoleTag() {
  return <CharTag name={t("common.unassigned")} colour="var(--grey)" role="unassigned" />;
}
