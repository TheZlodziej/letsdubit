// SoundPort on the browser's Web Audio (DUB-57): one character's original takes, in time with the editor's video.
import type { SoundPort } from "../../ports";

export function webAudioSound(): SoundPort {
  let ctx: AudioContext | null = null;
  let gain: GainNode | null = null;
  const decoded = new Map<string, Promise<AudioBuffer | null>>();
  let playing: AudioBufferSourceNode[] = [];
  // Each play() stops what an earlier one started, including clips still being decoded for it.
  let round = 0;

  const buffer = (url: string) => {
    let b = decoded.get(url);
    if (!b) {
      b = fetch(url).then((r) => r.arrayBuffer()).then((data) => ctx!.decodeAudioData(data)).catch(() => null);
      decoded.set(url, b);
    }
    return b;
  };
  const stop = () => {
    round++;
    for (const s of playing) { try { s.stop(); } catch { /* not started */ } }
    playing = [];
  };

  return {
    play(clips, atMs, volume) {
      stop();
      ctx ??= new AudioContext();
      if (!gain) { gain = ctx.createGain(); gain.connect(ctx.destination); }
      gain.gain.value = volume;
      void ctx.resume();
      const mine = round, c = ctx, g = gain;
      // Where the video's clock was at `atMs`, on the sound's clock.
      const zero = c.currentTime - atMs / 1000;
      // Only this character's files stay decoded (they're small; another character's are decoded again).
      for (const url of [...decoded.keys()]) if (!clips.some((k) => k.url === url)) decoded.delete(url);
      for (const clip of clips) {
        void buffer(clip.url).then((b) => {
          if (!b || mine !== round) return;
          const start = zero + clip.fromMs / 1000;
          const into = Math.max(0, c.currentTime - start);
          if (into >= b.duration) return;
          const s = c.createBufferSource();
          s.buffer = b;
          s.connect(g);
          s.start(Math.max(c.currentTime, start), into);
          playing.push(s);
          s.onended = () => { playing = playing.filter((x) => x !== s); };
        });
      }
    },
    stop,
  };
}
