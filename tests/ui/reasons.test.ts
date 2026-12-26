// The desktop app, the server and the browser player give the UI codes, not words (DUB-181): each has its text, and no
// text is left over.
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { logLine, reason, reasonAlone, setLanguage } from "../../client/ui/src/language";

const root = join(__dirname, "../..");
const files = (pattern: string) => globSync(pattern, { cwd: root }).map((f) => readFileSync(join(root, f), "utf8"));
const rust = [...files("client/{core,desktop/src-tauri}/src/**/*.rs"), ...files("client/adapters/*/src/**/*.rs"), ...files("server/relay/src/**/*.rs")]
  .map((s) => s.split("#[cfg(test)]\nmod tests")[0]);
const web = [...files("client/web/src/**/*.ts"), ...files("client/ui/src/adapters/**/*.ts")];
const CODE = /"@([a-z0-9_]+)"|\b(?:reason|coded)\(\s*(?:if [^{]*\{ "([a-z0-9_]+)" \} else \{ "([a-z0-9_]+)" \}|"([a-z0-9_]+)")/g;
/** What `why` calls the errors of the computer itself. */
const kinds = readFileSync(join(root, "client/core/src/reason.rs"), "utf8").matchAll(/=> ("[a-z_]+"),$/gm);
const codes = new Set([...[...rust, ...web].flatMap((s) => [...s.matchAll(CODE)]), ...[...kinds].map((k) => ["", k[1].replaceAll('"', "")])]
  .flatMap((m) => m.slice(1).filter(Boolean)));
const texts = parse(readFileSync(join(root, "client/ui/src/language/en.yaml"), "utf8")) as Record<string, Record<string, string>>;
const known = new Set([...Object.keys(texts.reasons), ...Object.keys(texts.log)]);

describe("the codes for why something failed", () => {
  it("each have a text", () => {
    const missing = [...codes].filter((c) => !known.has(c));
    expect(missing).toEqual([]);
  });

  it("are all still used", () => {
    const ofTheUi = ["unexpected", "unknown"];
    expect([...known].filter((c) => !codes.has(c) && !ofTheUi.includes(c))).toEqual([]);
  });
});

describe("what they say", () => {
  afterEach(() => setLanguage("en"));
  const US = "\u001f";

  it("goes after because, in the language shown", () => {
    expect(reason("@disk_full")).toBe("your disk is full");
    expect(reason(new Error(`@port_used${US}port${US}8080`))).toBe("port 8080 is in use (pick another)");
    setLanguage("pl");
    expect(reason("@disk_full")).toBe("Twój dysk jest pełny");
  });

  it("is a sentence when it's alone", () => {
    expect(reasonAlone("@disk_full")).toBe("Your disk is full.");
  });

  it("keeps the words of an error nobody knows, to report it", () => {
    expect(reason("os error 1455.")).toBe("an unexpected error happened (os error 1455)");
    expect(reason("@nonsense")).toBe("an unexpected error happened (@nonsense)");
    expect(reason("")).toBe("something unexpected happened");
  });

  it("fills in the server's log, with codes in codes", () => {
    expect(logLine(`@disconnected${US}who${US}@someone${US}address${US}10.0.0.2`)).toBe("Someone disconnected (10.0.0.2).");
    setLanguage("pl");
    expect(logLine(`@made${US}name${US}Ola${US}code${US}ABC-123`)).toBe("Ola tworzy lobby ABC-123.");
    expect(logLine("Server started")).toBe("Server started");
  });
});
