import { t } from "../language";
import { isMac } from "./keys";

const isLinux = (): boolean => /Linux|X11/.test(globalThis.navigator?.platform || globalThis.navigator?.userAgent || "");

/** Opening a folder, by the name of the computer's own file manager (DUB-222). Linux has many, so it has no name there. */
export const revealLabel = (): string => (isMac() ? t("common.reveal_mac") : isLinux() ? t("common.reveal_linux") : t("common.reveal"));
