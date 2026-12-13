// AC3: the UI's colour tokens are the design sheet's, for light and dark.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import tokens from "../fixtures/design-tokens.json";

const cssPath = resolve(__dirname, "../../client/ui/src/tokens/tokens.css");

function declarations(css: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    found.set(m[1], m[2].replace(/\s+/g, "").toUpperCase());
  }
  return found;
}

describe("design tokens", () => {
  it("tokens.css exists in the UI", () => {
    expect(existsSync(cssPath), `${cssPath} is missing`).toBe(true);
  });

  it.each(Object.entries(tokens.colors))("%s matches the design sheet", (name, [light, dark]) => {
    const css = existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "";
    expect(declarations(css).get(name)).toBe(`LIGHT-DARK(${light},${dark})`);
  });

  it("follows the OS light or dark setting and uses the sheet's font", () => {
    const css = existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "";
    expect(css).toMatch(/color-scheme\s*:\s*light\s+dark/);
    expect(css).toContain(tokens.fontFamily);
  });
});
