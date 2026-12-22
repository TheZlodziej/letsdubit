import { useId } from "react";
import type { Theme, ThemeColours } from "../../ports";
import { themeTokens, type ThemeName } from "../../theme/theme";

function Window({ name, colours }: { name: ThemeName; colours: ThemeColours }) {
  const c = themeTokens(name, colours[name]);
  return (
    <>
      <rect width="168" height="96" fill={c.bg} />
      <rect width="44" height="96" fill={c.side} />
      <rect x="8" y="26" width="28" height="9" rx="3" fill={c.accent} />
      <rect x="8" y="41" width="22" height="5" rx="2.5" fill={c.strong} />
      <rect x="8" y="53" width="25" height="5" rx="2.5" fill={c.strong} />
      <rect x="56" y="14" width="44" height="7" rx="3.5" fill={c.text} />
      {[56, 110].map((x) => (
        <g key={x}>
          <rect x={x} y="30" width="46" height="52" rx="5" fill={c.card} stroke={c.line} />
          <rect x={x + 7} y="68" width="32" height="8" rx="3" fill={c.accent} />
        </g>
      ))}
    </>
  );
}

/** A small picture of the app in a theme, in the colours picked for it; System is half of each. */
export function ThemePreview({ theme, colours }: { theme: Theme; colours: ThemeColours }) {
  const id = useId();
  return (
    <svg viewBox="0 0 168 96" aria-hidden="true" className="theme-pic">
      <Window name={theme === "dark" ? "dark" : "light"} colours={colours} />
      {theme === "system" && <>
        <clipPath id={id}><path d="M100.8 0H168V96H67.2z" /></clipPath>
        <g clipPath={`url(#${id})`}><Window name="dark" colours={colours} /></g>
      </>}
    </svg>
  );
}
