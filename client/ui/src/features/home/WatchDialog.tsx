import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { useEscape } from "../../components/useEscape";

/** Plays a dubbed video over Library (DUB-80). `url` answers null when its file is gone; `onPrevious` and `onNext` are
 *  missing at the list's ends. */
export function WatchDialog({ name, url, onPrevious, onNext, onClose }: {
  name: string; url: () => Promise<string | null>; onPrevious?: () => void; onNext?: () => void; onClose: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const player = useRef<HTMLVideoElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  // The second click of a double-click on the row lands here: it mustn't pause the video.
  const clicked = useRef(false);
  const onClick = (e: React.MouseEvent) => { if (e.detail > 1 && !clicked.current) e.preventDefault(); clicked.current = true; };
  // Escape in full screen only leaves full screen.
  useEscape(() => { if (document.fullscreenElement) void document.exitFullscreen(); else onClose(); });
  useEffect(() => {
    let live = true;
    close.current?.focus();
    url().then(
      (u) => { if (live) { if (u) setSrc(u); else setProblem("Can't find the video. It may have been moved or deleted."); } },
      () => live && setProblem("Can't play this video."),
    );
    return () => { live = false; };
  // Asked once, when it opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // So Space pauses it.
  useEffect(() => { if (src) player.current?.focus(); }, [src]);
  return (
    <div className="overlay">
      <div role="dialog" aria-modal="true" aria-labelledby="watch-h" className="dialog watch">
        <div className="watch-h">
          <h2 id="watch-h" className="dialog-h ed-cut" title={name}>{name}</h2>
          <button type="button" className="tp" aria-label="Previous video" title="Previous video" disabled={!onPrevious} onClick={onPrevious}><Icon name="prev" /></button>
          <button type="button" className="tp" aria-label="Next video" title="Next video" disabled={!onNext} onClick={onNext}><Icon name="next" /></button>
          <button ref={close} type="button" className="tp" aria-label="Close video" title="Close video" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="watch-stage">
          {problem ? <p role="alert">{problem}</p>
            : src && <video ref={player} src={src} controls autoPlay tabIndex={0} aria-label="Dubbed video" onClick={onClick} onError={() => setProblem("Can't play this video.")} />}
        </div>
      </div>
    </div>
  );
}
