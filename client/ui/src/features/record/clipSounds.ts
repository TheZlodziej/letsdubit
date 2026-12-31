// A clip's two more sounds (DUB-202): `uuid` boxes after its MP4, as client/core/src/clip_sounds.rs writes them.

const OURS = "letsdubit-sounds";
/** The box's size and name, whose it is, and which sound. */
const HEAD = 8 + OURS.length + 1;

export interface ClipSounds {
  /** The scene without the line's character. */
  without: string;
  /** The line's own voice, as long as the clip. */
  voice: string;
}

/** The sounds in a clip: without the character, and the line's own voice. null for a clip without them. */
export function soundsIn(bytes: ArrayBuffer): { without: ArrayBuffer; voice: ArrayBuffer } | null {
  const view = new DataView(bytes);
  const name = (at: number, n: number) => String.fromCharCode(...new Uint8Array(bytes, at, n));
  const found: ArrayBuffer[] = [];
  for (let at = 0; at + 8 <= bytes.byteLength;) {
    const size = view.getUint32(at);
    if (size < 8 || at + size > bytes.byteLength) break;
    if (size > HEAD && name(at + 4, 4) === "uuid" && name(at + 8, OURS.length) === OURS) found[view.getUint8(at + HEAD - 1)] = bytes.slice(at + HEAD, at + size);
    at += size;
  }
  return found[0] && found[1] ? { without: found[0], voice: found[1] } : null;
}

/** Reads a clip's sounds, as addresses to play from; whoever asks revokes them. */
export async function clipSounds(url: string): Promise<ClipSounds | null> {
  const sounds = soundsIn(await (await fetch(url)).arrayBuffer());
  const play = (b: ArrayBuffer) => URL.createObjectURL(new Blob([b], { type: "audio/mp4" }));
  return sounds && { without: play(sounds.without), voice: play(sounds.voice) };
}
