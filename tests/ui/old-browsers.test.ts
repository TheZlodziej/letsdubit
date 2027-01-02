// DUB-216 (B80): browsers from before light-dark() (2024) show the app in its colours, by the system's look.
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(`client/ui/src/${path}`, "utf8");
const plain = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const values = (css: string) => new Map([...plain(css).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2]]));

it("have the same colours as tokens.css, in Light and in Dark", () => {
  const [light, dark] = read("tokens/old-browsers.css").split("@media (prefers-color-scheme: dark)").map(values);
  const both = [...values(read("tokens/tokens.css"))].filter(([, v]) => v.includes("light-dark("));
  expect(both.length).toBeGreaterThan(20);
  const side = (v: string, i: number) => v.replace(/light-dark\(((?:[^(),]|\([^)]*\))+),\s*((?:[^(),]|\([^)]*\))+)\)/g, (_, l: string, d: string) => [l, d][i].trim());
  for (const [name, v] of both) expect([name, light.get(name), dark.get(name)]).toEqual([name, side(v, 0), side(v, 1)]);
});

it("only they get them, after tokens.css", () => {
  expect(plain(read("tokens/old-browsers.css")).trim()).toMatch(/^@supports not \(color: light-dark\(/);
  const app = read("App.tsx");
  expect(app.indexOf("tokens/old-browsers.css")).toBeGreaterThan(app.indexOf("tokens/tokens.css"));
});
