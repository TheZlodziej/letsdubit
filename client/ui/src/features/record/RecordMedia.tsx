import type { Recorder } from "./useRecord";
import { t } from "../../language";

/** What Record plays: the line's video, my take, the sound without the character, and the line's own voice. */
export function RecordMedia({ record: { project, src, cantPlay, media } }: { record: Recorder }) {
  return (
    <>
      {src && !cantPlay && <video ref={media.player} src={src} preload="auto" playsInline aria-label={t("record.video_of", { name: project.name })} onTimeUpdate={media.onClock} onPause={media.onPaused}
        onError={media.onError} onLoadedMetadata={media.onLoadedMetadata} />}
      {media.takeUrl && <audio ref={media.takeEl} data-take src={media.takeUrl} preload="auto" />}
      {media.others && <audio ref={media.othersEl} data-others src={media.others} preload="auto" />}
      {media.voice && <audio ref={media.voiceEl} data-voice src={media.voice} preload="auto" />}
    </>
  );
}
