// DUB-181 (Jakub, 26 Dec): the app's languages are YAML files, and every text on the screen comes from them.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { parse } from "yaml";

const UI = join(__dirname, "../../client/ui/src");
const LANGUAGE = join(UI, "language");
type Words = Record<string, string | Record<string, string>>;
type File = { language: string } & Record<string, Words>;
const files = Object.fromEntries(readdirSync(LANGUAGE).filter((f) => f.endsWith(".yaml"))
  .map((f) => [f.replace(".yaml", ""), parse(readFileSync(join(LANGUAGE, f), "utf8")) as File]));
const sections = (f: File) => Object.entries(f).filter((e): e is [string, Words] => typeof e[1] === "object");
const keysOf = (f: File) => sections(f).flatMap(([s, words]) => Object.keys(words).map((k) => `${s}.${k}`));
const forms = (text: string | Record<string, string>) => (typeof text === "string" ? [text] : Object.values(text));
const holes = (text: string) => new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
const at = (f: File, key: string) => { const [s, k] = key.split("."); return f[s][k]; };

const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const path = join(dir, f);
  if (statSync(path).isDirectory()) return path === LANGUAGE ? [] : sources(path);
  return /\.tsx?$/.test(f) && !f.endsWith(".d.ts") ? [path] : [];
});
const code = sources(UI).map((path) => ({ name: relative(UI, path), path, text: readFileSync(path, "utf8") }));

describe("the language files", () => {
  const en = files.en;

  it("there are English and Polish", () => {
    expect(Object.values(files).map((f) => f.language)).toEqual(["English", "Polski"]);
  });

  it.each(Object.keys(files))("%s has every text, in the same order, with the same values", (code) => {
    expect(keysOf(files[code])).toEqual(keysOf(en));
    const wrong = keysOf(en).filter((key) => {
      const wanted = new Set(forms(at(en, key)).flatMap((t) => [...holes(t)]));
      const has = new Set(forms(at(files[code], key)).flatMap((t) => [...holes(t)]));
      // A number can be written out in one of the languages ("1 line").
      for (const s of [wanted, has]) s.delete("n");
      return wanted.size !== has.size || [...wanted].some((h) => !has.has(h));
    });
    expect(wrong).toEqual([]);
  });

  it.each(Object.keys(files))("%s has every form its numbers need", (code) => {
    // "other" is for fractions, which nothing here counts in; it stands in for a form that isn't given.
    const needed = new Set([1, 2, 5, 12, 21, 22].map((n) => new Intl.PluralRules(code).select(n)));
    const missing = keysOf(files[code]).filter((key) => {
      const text = at(files[code], key);
      return typeof text === "object" && !("other" in text && [...needed].every((form) => form in text || form === "many" || Object.keys(text).length === 2));
    });
    expect(missing).toEqual([]);
  });

  it.each(Object.keys(files))("%s keeps to the formats of docs/messages.md", (code) => {
    const bad = keysOf(files[code]).flatMap((key) => forms(at(files[code], key)).filter((t) =>
      // "Error: why" and "name: why" (Jakub: "I dont like the “Error: {text}” or “{name}: {reason}” format").
      /\{\w+\}: \{(reason|details)\}|^(Error|Błąd): |Couldn't|Can't /.test(t)
      // The same marks everywhere.
      || /’|\.\.\.|—/.test(t)
      // A failure is a whole sentence with a period.
      || (/^(Failed to|Nie udało się) /.test(t) && !/[.!]$/.test(t) && !["projects.list_title", "editor.lines_failed_title", "library.list_title"].includes(key))).map((t) => `${key}: ${t}`));
    expect(bad).toEqual([]);
  });
});

describe("every text on the screen comes from the language files", () => {
  const written = code.map((c) => c.text).join("\n");
  const keys = new Set(keysOf(files.en));

  it("every key used is in the files", () => {
    const names = new Set(sections(files.en).map(([s]) => s));
    const used = [...written.matchAll(/"([a-z_]+)\.([a-z_0-9]+)"/g)].filter((m) => names.has(m[1])).map((m) => `${m[1]}.${m[2]}`);
    expect(used.length).toBeGreaterThan(500);
    expect([...new Set(used)].filter((k) => !keys.has(k))).toEqual([]);
  });

  it("every text in the files is used", () => {
    // `settings.${folder}_changed`: a key with a part filled in.
    const patterns = [...written.matchAll(/`([a-z_]+\.[^`\s]*\$\{[^`]*)`/g)].map((m) => new RegExp(`^${m[1].replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, "@").split("@").map((p) => p.replace(".", "\\.")).join("\\w+")}$`));
    // What the desktop app, the player core and the server say by a code: tests/ui/reasons.test.ts.
    const unused = [...keys].filter((k) => !/^(reasons|log)\./.test(k) && !written.includes(`"${k}"`) && !patterns.some((p) => p.test(k)));
    expect(unused).toEqual([]);
  });

  /** Names, keys and things that are the same in every language. */
  const SAME = /^(Let's dub it!|YouTube|Esc|Enter|Shift\+|KXR-428|Whisper Large v3 Turbo|MossFormer2|UVR MDX-Net|UVR-MDX-NET-Voc_FT\.onnx|Pyannote Segmentation 3\.0|Stopped|Library|Projects|WAVEfmt |[A-Z]|#[0-9A-F]{6})$/;
  const human = (s: string) => /[A-Z][a-z]|[a-z] [a-z]/.test(s) || /[’…]/.test(s);
  /** Attributes that hold no words. */
  const NO_WORDS = /^(className|type|kind|role|d|viewBox|style|id|htmlFor|key|icon|fill|stroke|points|transform|width|height|rel|target|autoComplete|inputMode|aria-(live|labelledby|describedby|controls|hidden|haspopup|current)|data-.*)$/;
  /** Props and attributes that always hold words, also a single small one ("code"). */
  const WORDS = /^(label|copyLabel|title|text|yes|no|alt|placeholder|aria-label|aria-valuetext|search|said)$/;

  const plain = (path: string, text: string) => {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const found: string[] = [];
    const visit = (n: ts.Node): void => {
      const say = (s: string) => found.push(`${relative(UI, path)}:${source.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${s.trim()}`);
      const parent = n.parent;
      if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isLiteralTypeNode(n)) return;
      if (ts.isJsxText(n)) {
        const s = n.text.replace(/&apos;/g, "'").trim();
        if (/[A-Za-z]{2}/.test(s) && !SAME.test(s)) say(s);
      } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        const attribute = ts.isJsxAttribute(parent) ? parent.name.getText() : ts.isPropertyAssignment(parent) && parent.initializer === n ? parent.name.getText() : "";
        const compared = ts.isBinaryExpression(parent) && /^[!=]==$/.test(parent.operatorToken.getText()) || ts.isCaseClause(parent);
        if (compared || NO_WORDS.test(attribute) || SAME.test(n.text)) return;
        // Keys and ids aren't words: "ArrowUp", "letsdubit.joinServer", "24px 48px".
        const words = WORDS.test(attribute) ? /[A-Za-z]{2}/.test(n.text) && !/^[a-z_]+\.[a-z_0-9]+$/.test(n.text) && !/^[a-z]+:\/\/|^\w+\.com/.test(n.text)
          : human(n.text) && / /.test(n.text) && /^[A-Z“]/.test(n.text);
        if (words) say(n.text);
      } else if (ts.isTemplateExpression(n)) {
        const s = n.getText().replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, "#");
        if (/(^`|[ .:“])[A-Z][a-z]+ |[a-z]{2} #|# [a-z]{3}/.test(s) && !/px|fr\b| auto`|btn|fld|dialog-|drop|^`[a-z-]+ [a-z-]*#/.test(s)) say(s);
      }
      ts.forEachChild(n, visit);
    };
    visit(source);
    return found;
  };

  it("none is written in the code", () => {
    // The adapters that make a sound or a file write code of their own, not texts.
    expect(code.filter((c) => !/^adapters\/webaudio|^wav\.ts/.test(c.name)).flatMap((c) => plain(c.path, c.text))).toEqual([]);
  });

  it("one written in the code would be found", () => {
    const sample = 'const A = () => <button title="Close" aria-label={`Delete ${name}`}>Save it</button>; notify({ title: "Your disk is full" }); const x = <Copy label="code" />;';
    expect(plain(join(UI, "sample.tsx"), sample)).toHaveLength(5);
  });
});
