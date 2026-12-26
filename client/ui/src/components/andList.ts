import { t } from "../language";
/** "Ola", "Ola and Jan", "Ola, Jan and Zosia". */
export const andList = (n: string[]) => (n.length < 2 ? n.join("") : t("common.and", { some: n.slice(0, -1).join(", "), last: n[n.length - 1] }));
