import type { Recording } from "../../ports";
import { speech } from "./loudness";
import { peaks } from "./peaks";

async function decoded(url: string): Promise<Recording> {
  const bytes = await (await fetch(url)).arrayBuffer();
  const sound = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(bytes);
  return { rate: sound.sampleRate, samples: sound.getChannelData(0) };
}

/** How loud the voice in a clip is between two times in it; null when it's silent. */
export async function clipLoudness(url: string, fromMs: number, toMs: number): Promise<number | null> {
  const { rate, samples } = await decoded(url);
  return speech({ rate, samples: samples.subarray(Math.round((fromMs * rate) / 1000), Math.round((toMs * rate) / 1000)) });
}

const cache = new Map<string, Promise<Uint8Array>>();

/** A clip's loudness, 50 values a second from its start, decoded by the browser (Jakub, 17 Dec 23:54). */
export function clipPeaks(url: string): Promise<Uint8Array> {
  let p = cache.get(url);
  if (!p) {
    p = decoded(url).then(peaks);
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}
