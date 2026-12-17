import { peaks } from "./peaks";

const cache = new Map<string, Promise<Uint8Array>>();

/** A clip's loudness, 50 values a second from its start, decoded by the browser (Jakub, 17 Dec 23:54). */
export function clipPeaks(url: string): Promise<Uint8Array> {
  let p = cache.get(url);
  if (!p) {
    p = (async () => {
      const bytes = await (await fetch(url)).arrayBuffer();
      const sound = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(bytes);
      return peaks({ rate: sound.sampleRate, samples: sound.getChannelData(0) });
    })();
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}
