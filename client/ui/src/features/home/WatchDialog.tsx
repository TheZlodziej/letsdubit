import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { Icon } from "../../components/Icon";
import { useEscape } from "../../components/useEscape";
import { VideoPlayer } from "../../components/VideoPlayer";
import type { DubbedVideo, VideosPort } from "../../ports";
import { t } from "../../language";

/** Plays a dubbed video over Library (DUB-80). `previous` and `next` are missing at the list's ends. */
export function WatchDialog({ video, videos, previous, next, onClose }: {
  video: DubbedVideo; videos: VideosPort; previous?: () => void; next?: () => void; onClose: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => close.current?.focus(), []);
  // Escape in full screen only leaves full screen.
  useEscape(() => { if (document.fullscreenElement) void document.exitFullscreen(); else onClose(); });
  // The last video stays until the next one's address is here, so the player and its full screen stay too.
  useEffect(() => {
    let live = true;
    const show = (url: string | null, wrong: string, subs: string | null = null) => { if (live) { setSrc(url); setSubtitles(subs); setProblem(wrong); } };
    videos.url(video.folder).then(
      async (u) => show(u, u ? "" : t("library.missing_alone"), u && ((await videos.subtitles?.(video.folder).catch(() => null)) ?? null)),
      () => show(null, t("common.cant_play")),
    );
    return () => { live = false; };
  }, [videos, video.folder]);
  // Play opens this on the first click, so a double-click's second one lands somewhere in here: it does nothing.
  const fresh = useRef(false);
  const late = (e: MouseEvent) => {
    if (e.detail > 1 && !fresh.current) { e.preventDefault(); e.stopPropagation(); } else fresh.current = true;
  };
  return (
    <div className="overlay" onMouseDownCapture={late} onClickCapture={late}>
      <div role="dialog" aria-modal="true" aria-labelledby="watch-h" className="dialog watch">
        <div className="watch-h tight">
          <Icon name="library" size={20} />
          <h2 id="watch-h" className="dialog-h cut" title={video.project}>{video.project}</h2>
          <button ref={close} type="button" className="tp" aria-label={t("library.close_video")} title={t("library.close_video")} onClick={onClose}><Icon name="close" /></button>
        </div>
        <VideoPlayer src={src} problem={problem} subtitles={subtitles ?? undefined} autoPlay list={{ previous, next }} />
      </div>
    </div>
  );
}
