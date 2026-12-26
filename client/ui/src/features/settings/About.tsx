import { useEffect, useState } from "react";
import { SettingRow } from "../../components/SettingRow";
import { redoKey, shortcut } from "../../components/keys";

type Keys = [keys: string[], does: string][];

/** The keys of each screen, named as its buttons are. Read when shown: a Mac's differ. */
export const SHORTCUTS: { where: string; keys: () => Keys }[] = [
  { where: "Line editor", keys: () => [
    [["Space"], "Play or pause"],
    [["↑", "↓"], "Previous or next line"],
    [["I"], "Set Start to playhead"],
    [["O"], "Set End to playhead"],
    [["Delete"], "Remove line"],
    [[shortcut("Z")], "Undo"],
    [[redoKey()], "Redo"],
    [[shortcut("S")], "Save"],
    [[shortcut("A")], "Select all lines"],
    [[shortcut("C")], "Copy lines"],
    [[shortcut("X")], "Cut lines"],
    [[shortcut("V")], "Paste lines"],
  ] },
  { where: "Record", keys: () => [
    [["R"], "Record or retake"],
    [["Space"], "Preview"],
    [["Enter"], "Next line"],
    [["L"], "Leave for later"],
    [["↑", "↓"], "Previous or next line"],
    [[",", "."], "Move take start"],
    [["Esc"], "Stop or finish early"],
  ] },
  { where: "Video", keys: () => [
    [["Space"], "Play or pause"],
    [["←", "→"], "Back or forward 5 s"],
    [["F"], "Full screen"],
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
      <SettingRow name="Version"><span className="mono set-text">{now}</span></SettingRow>
      {SHORTCUTS.map(({ where, keys }) => (
        <SettingRow key={where} name={where} finds={keys().map(([, does]) => does)}>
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
