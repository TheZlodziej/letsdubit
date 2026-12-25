// BeepPort on the browser's Web Audio (DUB-143): the tone is made here, there is no sound file.
import type { BeepPort } from "../../ports";

const PITCH_HZ = 880;
const SECONDS = 0.1;
/** Of full volume: heard over the video, which may play under the countdown, without being loud. */
const VOLUME = 0.25;
/** In and out over this long, so the tone's edges don't click. */
const FADE_SECONDS = 0.01;

export function webAudioBeep(): BeepPort {
  let ctx: AudioContext | null = null;
  let tone: OscillatorNode | null = null;

  const ready = () => {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume();
    return ctx;
  };
  const stop = () => {
    tone?.stop();
    tone = null;
  };

  return {
    ready() { ready(); },
    beep() {
      stop();
      const c = ready();
      const from = c.currentTime, to = from + SECONDS;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(VOLUME, from + FADE_SECONDS);
      gain.gain.setValueAtTime(VOLUME, to - FADE_SECONDS);
      gain.gain.linearRampToValueAtTime(0, to);
      gain.connect(c.destination);
      tone = c.createOscillator();
      tone.frequency.value = PITCH_HZ;
      tone.connect(gain);
      tone.start(from);
      tone.stop(to);
    },
    stop,
  };
}
