import type { Recorder } from "./useRecord";
import { PARTS } from "./hearing";
import { t } from "../../language";

/** What Record plays: the line's video, my take, and the line's sounds, each on its own. */
export function RecordMedia({ record: { project, src, cantPlay, media } }: { record: Recorder }) {
  return (
    <>
      {src && !cantPlay && <video ref={media.player} src={src} preload="auto" playsInline aria-label={t("record.video_of", { name: project.name })} onTimeUpdate={media.onClock} onPause={media.onPaused}
        onError={media.onError} onLoadedMetadata={media.onLoadedMetadata} />}
      {media.takeUrl && <audio ref={media.takeEl} data-take src={media.takeUrl} preload="auto" />}
      {media.sounds && PARTS.map((part) => <audio key={part} ref={(el) => { media.soundEls.current[part] = el; }} data-part={part} src={media.sounds![part]} preload="auto" />)}
    </>
  );
}
