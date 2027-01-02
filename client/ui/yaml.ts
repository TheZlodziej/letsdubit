// Lets an import read a .yaml file as data, while building (the language files, DUB-181). The app itself has no YAML library.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { START_PAGE } from "./src/startPage";

export const yamlFiles = () => ({
  name: "yaml-files",
  transform(text: string, id: string) {
    return id.split("?")[0].endsWith(".yaml") ? { code: `export default ${JSON.stringify(parse(text))};`, map: null } : undefined;
  },
});

const LANGUAGE = join(import.meta.dirname, "src/language");

/** What the page says before the app is there, in every language: { en: { loading: "Loading…" } }. */
export function startWords(): Record<string, Record<keyof typeof START_PAGE, string>> {
  return Object.fromEntries(readdirSync(LANGUAGE).filter((f) => f.endsWith(".yaml")).map((f) => {
    const words = parse(readFileSync(join(LANGUAGE, f), "utf8"));
    const say = (key: string) => key.split(".").reduce((at, part) => at[part], words);
    return [f.replace(".yaml", ""), Object.fromEntries(Object.entries(START_PAGE).map(([name, key]) => [name, say(key)]))];
  })) as ReturnType<typeof startWords>;
}

/** Puts them into index.html, in place of START_WORDS (DUB-221). */
export const startPage = () => ({
  name: "start-page",
  transformIndexHtml: (html: string) => html.replace("START_WORDS", () => JSON.stringify(startWords()).replace(/</g, "\\u003c")),
});
