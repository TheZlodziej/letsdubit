// The UI's code with its texts in English in place, for the tests that read it (DUB-181).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const words = parse(readFileSync(resolve(__dirname, "../../../client/ui/src/language/en.yaml"), "utf8")) as Record<string, Record<string, unknown>>;
const text = (section: string, name: string) => { const said = words[section]?.[name]; return typeof said === "string" ? said : `${section}.${name}`; };

/** `title={t("common.save")}` as `title="Save"`, `>{t("common.save")}<` as `>Save<` and any other `t("common.save")` as `"Save"`. */
export const inEnglish = (code: string) => code
  .replace(/=\{t\("(\w+)\.(\w+)"\)\}/g, (_, s, n) => `="${text(s, n)}"`)
  .replace(/\{t\("(\w+)\.(\w+)"\)\}/g, (_, s, n) => text(s, n))
  .replace(/\bt\("(\w+)\.(\w+)"\)/g, (_, s, n) => `"${text(s, n)}"`);
