import type { ClipboardPort } from "../ports";

/** A value shown as text that copies itself on click and says so through `note` (DUB-59). Without a clipboard: plain text. */
export function CopyValue({ label, text, clipboard, note }: {
  label: string; text: string; clipboard?: ClipboardPort; note: (text: string, problem?: boolean) => void;
}) {
  if (!clipboard) return <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={text}>{text}</span>;
  const copy = async () => {
    try {
      await clipboard.write(text);
      note(`${label} copied`);
    } catch {
      note("Couldn't copy. Select it and copy it yourself.", true);
    }
  };
  return (
    <button type="button" className="copy-value mono" aria-label={`Copy ${label}`} title={`${text}\nClick to copy`} onClick={() => void copy()}>{text}</button>
  );
}
