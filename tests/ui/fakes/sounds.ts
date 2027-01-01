// A line's sounds as the app and its host write them: client/core/src/clip_sounds.rs (DUB-207).
import { vi } from "vitest";

/** An MP4 box. */
export const box = (name: string, body: string) => { const b = new TextEncoder().encode(`0000${name}${body}`); new DataView(b.buffer).setUint32(0, b.length); return [...b]; };
export const bytes = (...boxes: number[][]) => Uint8Array.from(boxes.flat()).buffer;
/** The character's voice, the other voices, and the background. */
export const lineSounds = () => bytes(box("uuid", "letsdubit-sounds\x01voice"), box("uuid", "letsdubit-sounds\x02others"), box("uuid", "letsdubit-sounds\x03background"));

/** jsdom has no addresses for made files: gives numbered ones, and what each was made of. */
export function blobs() {
  const made: { type: string }[] = [], gone: string[] = [];
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => `blob:${made.push(b) - 1}`, revokeObjectURL: (u: string) => { gone.push(u); } }));
  return { made, gone };
}
export const part = (name: "background" | "voice" | "others") => document.querySelector<HTMLAudioElement>(`audio[data-part=${name}]`);
