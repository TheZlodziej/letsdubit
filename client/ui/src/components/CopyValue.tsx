import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ClipboardPort } from "../ports";
import { CopyButton } from "./Field";
import { Icon, type IconName } from "./Icon";
import { cutPath } from "./shortPath";

/** A value you can only read, in a field with Copy; a click on the value copies it too (Jakub, 20 Dec 19:27). Without a clipboard there is no Copy. */
export function CopyValue({ label, copyLabel = label, text, clipboard, note, said, lead, path, children }: {
  label: string; copyLabel?: string; text: string; clipboard?: ClipboardPort; note: (text: string, problem?: boolean) => void; said?: string; lead?: IconName;
  /** A folder: one that doesn't fit is cut in the middle, so its disk and last folder show (DUB-222). */
  path?: boolean;
  /** More buttons, after Copy. */
  children?: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <span className="fld fld-mask mono" role="group" aria-label={label}>
      {lead && <span className="fld-lead"><Icon name={lead} /></span>}
      <span className="fld-value cut" title={text} data-copies={!!clipboard || undefined} onClick={() => button.current?.click()}>{path ? <PathText path={text} /> : text}</span>
      {clipboard && <CopyButton ref={button} label={copyLabel} text={text} clipboard={clipboard} note={note} said={said} />}
      {children}
    </span>
  );
}

/** A path that is cut in the middle to the room there is. */
function PathText({ path }: { path: string }) {
  const text = useRef<HTMLSpanElement>(null);
  /** How many letters there is room for. */
  const [room, setRoom] = useState(Infinity);
  useLayoutEffect(() => {
    const box = text.current?.parentElement;
    if (!box || typeof ResizeObserver === "undefined") return;
    const look = () => {
      const el = text.current!;
      // Every letter is as wide in this font.
      const letter = el.getBoundingClientRect().width / (el.textContent?.length || 1);
      if (letter) setRoom(Math.floor(box.clientWidth / letter + 0.01));
    };
    look();
    const size = new ResizeObserver(look);
    size.observe(box);
    return () => size.disconnect();
  }, [path]);
  return <span ref={text} className="path">{cutPath(path, room)}</span>;
}
