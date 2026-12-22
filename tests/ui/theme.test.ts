// DUB-81: own colours in Settings. The two defaults are the canvas's, and whatever is picked can still be read.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCENTS, applyColours, contrast, DEFAULTS, textOn, themeTokens, type ThemeName } from "../../client/ui/src/theme/theme";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/tokens/tokens.css"), "utf8");
const THEMES: ThemeName[] = ["light", "dark"];
type Name = keyof (typeof DEFAULTS)["light"];

/** What is written on what, all over the app. */
const READ: [Name, Name][] = [
  ...(["card", "bg", "side", "raised", "tint", "field"] as const).map((on): [Name, Name] => ["text", on]),
  ["text2", "card"], ["text2", "raised"], ["muted", "card"], ["muted", "bg"], ["muted", "raised"],
  ["link", "card"], ["link", "side"], ["link", "tint"],
  ...(["ok", "warn", "err"] as const).flatMap((n): [Name, Name][] => [[n, "card"], [n, "bg"], [n, `${n}-bg`]]),
  ["on-accent", "accent"],
];
const unreadable = (t: (typeof DEFAULTS)["light"]) => READ.filter(([a, on]) => contrast(t[a], t[on]) < 4.5).map(([a, on]) => `${a} on ${on}`);

describe("Colours (DUB-81)", () => {
  it("theme.ts and tokens.css have the same two defaults", () => {
    const inCss = [...css.matchAll(/--([a-z0-9-]+): light-dark\((#[0-9A-F]{6}), (#[0-9A-F]{6})\);/g)];
    expect(inCss.map((m) => m[1]).sort()).toEqual(Object.keys(DEFAULTS.light).sort());
    for (const [, name, light, dark] of inCss) expect([name, DEFAULTS.light[name as Name], DEFAULTS.dark[name as Name]]).toEqual([name, light, dark]);
  });

  it("both defaults can be read, also with each accent offered", () => {
    for (const theme of THEMES) {
      expect(unreadable(DEFAULTS[theme])).toEqual([]);
      for (const [, accent] of ACCENTS) expect(unreadable(themeTokens(theme, { accent }))).toEqual([]);
    }
  });

  it("AC6: any colours at all can still be read, one changed or all four", () => {
    const steps = ["#000000", "#7F7F7F", "#FFFFFF", "#D12F42", "#23833F", "#2F6BE6", "#E8C33B"];
    for (const theme of THEMES) {
      for (const a of steps) {
        for (const part of ["accent", "background", "panels", "text"] as const) expect([theme, part, a, unreadable(themeTokens(theme, { [part]: a }))]).toEqual([theme, part, a, []]);
        for (const b of steps) for (const c of steps) expect([a, b, c, unreadable(themeTokens(theme, { accent: "#8F48D6", background: a, panels: b, text: c }))]).toEqual([a, b, c, []]);
      }
    }
  });

  it("what is picked is what shows, when it can be read", () => {
    const t = themeTokens("dark", { accent: "#E8C33B", background: "#101010", panels: "#202020", text: "#EEEEEE" });
    expect([t.accent, t.bg, t.card, t.text]).toEqual(["#E8C33B", "#101010", "#202020", "#EEEEEE"]);
    expect(textOn("#E8C33B")).toBe("#14161F");
  });

  it("AC5: nothing picked leaves tokens.css alone, and one theme's colours don't touch the other's", () => {
    const root = document.createElement("div");
    applyColours(root, { light: {}, dark: {} });
    expect(root.style.cssText).toBe("");
    applyColours(root, { light: {}, dark: { accent: "#0B8272" } });
    expect(root.style.getPropertyValue("--accent")).toBe(`light-dark(${DEFAULTS.light.accent}, #0B8272)`);
    applyColours(root, { light: {}, dark: {} });
    expect(root.style.cssText).toBe("");
  });
});
