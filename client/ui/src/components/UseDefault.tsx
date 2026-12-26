import { FieldButton } from "./Field";
import { t } from "../language";

/** Puts a field back to its default: always this square icon button inside the field or its row, named "Use default" (Jakub, 19 Dec). */
export function UseDefault({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) {
  return <FieldButton icon="default" label={t("common.use_default")} disabled={disabled} onClick={onClick} />;
}
