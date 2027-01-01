// What Record plays of a line, each part on its own (DUB-202, DUB-207): `uuid` boxes as client/core/src/clip_sounds.rs
// writes them, for a player after the clip's MP4.
import type { Part } from "./hearing";

const OURS = "letsdubit-sounds";
/** The box's size and name, whose it is, and which sound. */
const HEAD = 8 + OURS.length + 1;

/** The line's parts; null when they aren't all there, as from a host with an older app. */
export function soundsIn(bytes: ArrayBuffer): Record<Part, ArrayBuffer> | null {
  const view = new DataView(bytes);
  const name = (at: number, n: number) => String.fromCharCode(...new Uint8Array(bytes, at, n));
  const found: ArrayBuffer[] = [];
  for (let at = 0; at + 8 <= bytes.byteLength;) {
    const size = view.getUint32(at);
    if (size < 8 || at + size > bytes.byteLength) break;
    if (size > HEAD && name(at + 4, 4) === "uuid" && name(at + 8, OURS.length) === OURS) found[view.getUint8(at + HEAD - 1)] = bytes.slice(at + HEAD, at + size);
    at += size;
  }
  const [, voice, others, background] = found;
  return voice && others && background ? { voice, others, background } : null;
}

/** Addresses to play the parts from; whoever asks revokes them. */
export function playable(bytes: ArrayBuffer): Record<Part, string> | null {
  const sounds = soundsIn(bytes);
  // The host's own are WAV files, a player's are made smaller.
  const wav = (b: ArrayBuffer) => String.fromCharCode(...new Uint8Array(b, 0, Math.min(4, b.byteLength))) === "RIFF";
  const play = (b: ArrayBuffer) => URL.createObjectURL(new Blob([b], { type: wav(b) ? "audio/wav" : "audio/mp4" }));
  return sounds && { voice: play(sounds.voice), others: play(sounds.others), background: play(sounds.background) };
}
