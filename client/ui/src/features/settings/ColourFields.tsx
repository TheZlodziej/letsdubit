import { useEffect, useState } from "react";
import { FieldButton } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Marked, useLeftOut } from "../../components/SettingRow";
import { UseDefault } from "../../components/UseDefault";
import type { Colours } from "../../ports";
import { ACCENTS, DEFAULTS, textOn, type ThemeName } from "../../theme/theme";
import { t } from "../../language";

/** The colours you can pick, and which one of the theme's each is. */
export const PARTS = [["accent", "settings.accent", "accent"], ["background", "settings.background", "bg"], ["panels", "settings.panels", "card"], ["text", "settings.text", "text"]] as const;

/** "#1a2b3c", "1a2b3c" or " #1A2B3C " as "#1A2B3C"; null for anything else. */
export function hexOf(raw: string): string | null {
  const m = /^\s*#?([0-9a-f]{6})\s*$/i.exec(raw);
  return m && `#${m[1].toUpperCase()}`;
}

type Dropper = new () => { open(): Promise<{ sRGBHex: string }> };
/** Picks a colour from anywhere on the screen, where the browser can. */
const dropper = () => (globalThis as { EyeDropper?: Dropper }).EyeDropper;

/** One colour: a square that opens the picker, its code, a pick from the screen and Use default. */
function ColourField({ name, value, standard, onPick }: { name: string; value: string; standard: string; onPick: (hex: string) => void }) {
  const [raw, setRaw] = useState(value);
  useEffect(() => { setRaw((r) => (hexOf(r) === value ? r : value)); }, [value]);
  const Pick = dropper();
  return (
    <div className="colour-row">
      <span><Marked text={name} /></span>
      <span className="fld fld-mask mono colour-field">
        <label className="fld-btn" title={t("settings.pick", { name })}>
          <span className="colour-swatch" style={{ background: value }} />
          <input type="color" aria-label={t("settings.pick", { name })} value={value.toLowerCase()} onChange={(e) => onPick(e.target.value.toUpperCase())} />
        </label>
        <input aria-label={name} value={raw} spellCheck={false} maxLength={9} aria-invalid={!hexOf(raw) || undefined}
          onChange={(e) => { setRaw(e.target.value); const hex = hexOf(e.target.value); if (hex) onPick(hex); }}
          // A code that isn't one goes back to the colour in use.
          onBlur={() => setRaw(value)} />
        {Pick && <FieldButton icon="pipette" label={t("settings.pick_screen", { name })} onClick={() => { new Pick().open().then((c) => { const hex = hexOf(c.sRGBHex); if (hex) onPick(hex); }, () => {}); }} />}
        <UseDefault disabled={value === standard} onClick={() => onPick(standard)} />
      </span>
    </div>
  );
}

/** The accents to pick from and the four colours of one theme. What equals the default isn't kept. */
export function ColourFields({ theme, colours, onColours }: { theme: ThemeName; colours: Colours; onColours: (c: Colours) => void }) {
  const standard = DEFAULTS[theme];
  const pick = (part: keyof Colours, is: string) => (hex: string) => {
    const { [part]: _, ...rest } = colours;
    onColours(hex === is ? rest : { ...rest, [part]: hex });
  };
  const accent = colours.accent ?? standard.accent;
  const title = theme === "dark" ? t("settings.dark_colours") : t("settings.light_colours");
  const noAccents = useLeftOut(t("find_words.accent_colour"), t("settings.accent_colour"));
  const noColours = useLeftOut(t("find_words.colours"), title, ...PARTS.map(([, n]) => t(n)));
  return (
    <>
      <section className="set-part" aria-labelledby="s-accents" hidden={noAccents}>
        <h3 id="s-accents" className="h2"><Marked text={t("settings.accent_colour")} /></h3>
        <div className="accents">
          {ACCENTS.map(([name, colour], i) => {
            // The first is the default, which Light has a little darker.
            const own = i === 0 ? standard.accent : colour;
            return (
              <button key={name} type="button" aria-label={t(name)} title={t(name)} aria-pressed={own === accent} style={{ background: own, color: textOn(own) }} onClick={() => pick("accent", standard.accent)(own)}>
                {own === accent && <Icon name="check" size={18} />}
              </button>
            );
          })}
        </div>
      </section>
      <section className="set-part" aria-labelledby="s-colours" hidden={noColours}>
        <h3 id="s-colours" className="h2"><Marked text={title} /></h3>
        <div className="colour-grid">
          {PARTS.map(([part, name, token]) => <ColourField key={part} name={t(name)} value={colours[part] ?? standard[token]} standard={standard[token]} onPick={pick(part, standard[token])} />)}
        </div>
      </section>
    </>
  );
}
