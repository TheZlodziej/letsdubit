import { useEffect, useState } from "react";
import type { SpeechPort } from "../../ports";

/** How far the download of the models is, in percent, whichever screen started it; null when there is none. It's looked
 *  for again when `again` changes: where one could have been started. */
export function useModelDownload(speech: SpeechPort | undefined, again: unknown): number | null {
  const [percent, setPercent] = useState<number | null>(null);
  useEffect(() => {
    const now = speech?.running();
    if (!speech || !now) return;
    let live = true;
    const end = () => { if (live) setPercent(null); };
    setPercent(now.percent);
    // The one that runs is joined, not started again.
    speech.download((p) => { if (live) setPercent(p.percent); }).then(end, end);
    return () => { live = false; };
  }, [speech, again]);
  return percent;
}
