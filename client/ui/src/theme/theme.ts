import type { Colours, ThemeColours } from "../ports";

/** One theme's colours, by the names in tokens.css. */
type Tokens = Record<
  "bg" | "side" | "card" | "raised" | "field" | "line" | "strong" | "text" | "text2" | "muted" | "accent" | "on-accent" | "link" | "tint"
  | "ok" | "ok-bg" | "warn" | "warn-bg" | "err" | "err-bg" | "err-fill" | "violet" | "pink" | "teal" | "orange" | "grey", string>;
export type ThemeName = keyof ThemeColours;

/** The two defaults, the same as in tokens.css (a test compares them). */
export const DEFAULTS: Record<ThemeName, Tokens> = {
  light: {
    bg: "#F5F6FB", side: "#FFFFFF", card: "#FFFFFF", raised: "#ECEEF6", field: "#FFFFFF", line: "#DFE2ED", strong: "#B9BFD2",
    text: "#14161F", text2: "#343949", muted: "#5B6278", accent: "#5454E0", "on-accent": "#FFFFFF", link: "#4747D1", tint: "#E3E4FD",
    ok: "#0A7A54", "ok-bg": "#DDF5EA", warn: "#855700", "warn-bg": "#FFF2D6", err: "#BF2436", "err-bg": "#FDE7EA", "err-fill": "#C92B3E",
    violet: "#7044D6", pink: "#BF2675", teal: "#0B7A6B", orange: "#B34D0E", grey: "#5B6278",
  },
  dark: {
    bg: "#0F1118", side: "#12141D", card: "#171A25", raised: "#212535", field: "#0B0D13", line: "#272B3B", strong: "#3D435A",
    text: "#F2F4FA", text2: "#C5CAD9", muted: "#979EB4", accent: "#5B5BEA", "on-accent": "#FFFFFF", link: "#9A9EFF", tint: "#262A5C",
    ok: "#4AD6A0", "ok-bg": "#14322A", warn: "#F5C451", "warn-bg": "#352B14", err: "#FF7D88", "err-bg": "#3D1B24", "err-fill": "#D12F42",
    violet: "#A98BFF", pink: "#F57BBE", teal: "#4FD6BE", orange: "#FFA36B", grey: "#979EB4",
  },
};

/** The accents offered as squares in Settings, each by the key of its name. */
export const ACCENTS: [name: string, colour: string][] = [
  ["colours.indigo", "#5B5BEA"], ["colours.blue", "#2F6BE6"], ["colours.sky", "#0E7DB8"], ["colours.teal", "#0B8272"], ["colours.green", "#23833F"],
  ["colours.yellow", "#E8C33B"], ["colours.orange", "#F08A32"], ["colours.red", "#D12F42"], ["colours.pink", "#CF3482"], ["colours.purple", "#8F48D6"],
];

/** The contrast everything you read keeps, a little over the 4.5 of WCAG AA. */
const READABLE = 4.6;
const LIGHT_TEXT = "#FFFFFF";
const DARK_TEXT = "#14161F";

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** `a` with this much (0 to 1) of `b` in it. */
function mix(a: string, b: string, part: number): string {
  const to = channels(b);
  return `#${channels(a).map((v, i) => Math.round(v * (1 - part) + to[i] * part).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** `colour` moved towards `to` until it can be read on all of `on`. */
function readable(colour: string, to: string, on: string[], want = READABLE): string {
  for (let part = 0; part < 1; part += 0.02) {
    const c = mix(colour, to, part);
    if (on.every((bg) => contrast(c, bg) >= want)) return c;
  }
  return to;
}

/** White, or the dark text, whichever can be read on `colour`; black where the dark text isn't dark enough. */
export const textOn = (colour: string) => [LIGHT_TEXT, DARK_TEXT].find((t) => contrast(colour, t) >= 4.5) ?? "#000000";

/**
 * Every colour of a theme, worked out from the ones picked in Settings. What isn't changed stays the default's, unless it
 * couldn't be read: text moves towards white or black, and of two picked surfaces the background gives way to the panels.
 */
export function themeTokens(name: ThemeName, picked: Colours): Tokens {
  const d = { ...DEFAULTS[name] };
  const { accent, background, panels, text } = picked;
  if (!accent && !background && !panels && !text) return d;
  const surfaces = !!(background || panels);
  if (background) d.bg = background;
  if (panels) d.card = panels;
  if (surfaces || text) {
    const base = panels ?? background ?? d.card;
    d.text = readable(text ?? d.text, textOn(base), [base]);
    if (base === d.card) d.bg = readable(d.bg, d.card, [d.text]);
    else d.card = readable(d.card, d.bg, [d.text]);
  }
  const dark = luminance(d.text) > luminance(d.card);
  if (surfaces) {
    d.field = dark ? mix(d.bg, "#000000", 0.3) : mix(d.bg, "#FFFFFF", 0.6);
    d.side = readable(mix(d.bg, d.card, 0.4), d.card, [d.text]);
  }
  if (surfaces || text) {
    d.raised = readable(mix(d.card, d.text, 0.06), d.card, [d.text]);
    d.line = mix(d.card, d.text, 0.1);
    d.strong = mix(d.card, d.text, 0.24);
    d.text2 = readable(mix(d.text, d.card, 0.2), d.text, [d.card, d.raised], 7);
    d.muted = readable(mix(d.text, d.card, 0.4), d.text, [d.raised, d.bg]);
    d.grey = d.muted;
  }
  if (accent) { d.accent = accent; d["on-accent"] = textOn(accent); }
  d.tint = readable(mix(d.card, d.accent, dark ? 0.28 : 0.14), d.card, [d.text]);
  d.link = readable(d.accent, d.text, [d.card, d.tint, d.side]);
  for (const n of ["ok", "warn", "err", "violet", "pink", "teal", "orange"] as const) d[n] = readable(d[n], d.text, [d.card, d.bg, d.side]);
  for (const n of ["ok", "warn", "err"] as const) if (contrast(d[n], d[`${n}-bg`]) < 4.5) d[`${n}-bg`] = readable(mix(d.card, d[n], 0.16), d.card, [d[n]]);
  return d;
}

/** Puts the picked colours on the page, over tokens.css; without any, tokens.css is what counts. */
export function applyColours(root: HTMLElement, colours: ThemeColours) {
  const light = themeTokens("light", colours.light), dark = themeTokens("dark", colours.dark);
  for (const name of Object.keys(light) as (keyof Tokens)[]) {
    if (light[name] === DEFAULTS.light[name] && dark[name] === DEFAULTS.dark[name]) root.style.removeProperty(`--${name}`);
    else root.style.setProperty(`--${name}`, `light-dark(${light[name]}, ${dark[name]})`);
  }
}
