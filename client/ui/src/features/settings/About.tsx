import { useEffect, useState } from "react";
import { SettingRow } from "../../components/SettingRow";
import { enterKey, redoKey, shortcut } from "../../components/keys";
import { t } from "../../language";

type Keys = [keys: string[], does: string][];

/** The keys of each screen, named as its buttons are. Read when shown: a Mac's differ. */
export const SHORTCUTS: { where: "editor" | "record" | "video"; keys: () => Keys }[] = [
  { where: "editor", keys: () => [
    [[t("keys.space")], t("keys.play")],
    [["↑", "↓"], t("keys.lines")],
    [["I"], t("keys.start")],
    [["O"], t("keys.end")],
    [[t("keys.delete")], t("keys.remove")],
    [[shortcut("Z")], t("keys.undo")],
    [[redoKey()], t("keys.redo")],
    [[shortcut("S")], t("common.save")],
    [[shortcut("A")], t("keys.select")],
    [[shortcut("C")], t("keys.copy")],
    [[shortcut("X")], t("keys.cut")],
    [[shortcut("V")], t("keys.paste")],
  ] },
  { where: "record", keys: () => [
    [["R"], t("keys.retake")],
    [[t("keys.space")], t("keys.preview")],
    [[enterKey()], t("keys.next")],
    [["L"], t("keys.later")],
    [["↑", "↓"], t("keys.lines")],
    [[",", "."], t("keys.take_start")],
    [["Esc"], t("keys.finish")],
  ] },
  { where: "video", keys: () => [
    [[t("keys.space")], t("keys.play")],
    [["←", "→"], t("keys.seek")],
    [["F"], t("keys.full")],
  ] },
];

/** Settings, About: the app's version and its shortcuts (finding 98). */
export function About({ version }: { version?: () => Promise<string> }) {
  const [now, setNow] = useState("");
  useEffect(() => {
    let live = true;
    version?.().then((v) => live && setNow(v), () => {});
    return () => { live = false; };
  }, [version]);
  return (
    <>
      <SettingRow name={t("settings.version")} also={t("find_words.version")}><span className="mono set-text">{now}</span></SettingRow>
      {SHORTCUTS.map(({ where, keys }) => (
        <SettingRow key={where} name={t(`keys.${where}`)} also={t(`find_words.${where}`)} finds={keys().map(([, does]) => does)}>
          <dl className="keys">
            {keys().map(([k, does]) => (
              <div key={does}><dt>{k.map((x) => <kbd key={x} className="kbd">{x}</kbd>)}</dt><dd>{does}</dd></div>
            ))}
          </dl>
        </SettingRow>
      ))}
    </>
  );
}
