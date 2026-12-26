import { useEffect, useState } from "react";
import type { LinkFrames } from "../../ports";

/** A field's last letter to its picture: not one for each letter. */
const TYPING_MS = 250;

/** Which of the sheets shows `ms`, and where on it. */
export function frameAt({ columns, rows, everyMs, sheets }: LinkFrames, ms: number) {
  const n = Math.floor(ms / everyMs), each = columns * rows;
  const at = Math.min(Math.floor(n / each), sheets.length - 1);
  return { sheet: sheets[at], column: n % columns, row: Math.floor((n % each) / columns) };
}

/** The picked video at `ms`, the time being picked in From or To; its usual picture before that, or when there is none
 *  there (DUB-149). `pictureAt` makes one from a file, `frames` are YouTube's own. */
export function PartPicture({ usual, ms, frames, pictureAt }: { usual: string; ms: number | null; frames?: LinkFrames | null; pictureAt?: (ms: number) => Promise<string> }) {
  const [made, setMade] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (ms === null || !pictureAt) return;
    let live = true;
    const wait = setTimeout(() => pictureAt(ms).then((url) => live && setMade(url), () => undefined), TYPING_MS);
    return () => { live = false; clearTimeout(wait); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms]);
  return (
    <>
      <img src={made ?? usual} alt="" />
      {ms !== null && frames && !failed && <Frame frames={frames} ms={ms} onError={() => setFailed(true)} />}
    </>
  );
}

/** One picture of a sheet, over all of the box like the usual one. */
function Frame({ frames, ms, onError }: { frames: LinkFrames; ms: number; onError: () => void }) {
  const { width, height } = frames;
  const { sheet, column, row } = frameAt(frames, ms);
  // The last sheet can be smaller, so its size is known once it's here.
  const [size, setSize] = useState<{ sheet: string; width: number; height: number } | null>(null);
  return (
    <span className="picked-frame" style={{ aspectRatio: `${width} / ${height}`, [width / height < 16 / 9 ? "width" : "height"]: "100%", visibility: size?.sheet === sheet ? undefined : "hidden" }}>
      <img data-sheet src={sheet} alt="" onError={onError} onLoad={(e) => setSize({ sheet, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
        style={{ left: `${-column * 100}%`, top: `${-row * 100}%`, width: `${((size?.width ?? width) / width) * 100}%`, height: `${((size?.height ?? height) / height) * 100}%` }} />
    </span>
  );
}
