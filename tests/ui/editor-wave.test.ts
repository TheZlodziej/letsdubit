// DUB-29 (Jakub, 17 Dec 12:18): "change to similar waveform in lines editor", the bars dubbing has.
import { describe, expect, it } from "vitest";
import { waveBars } from "../../client/ui/src/features/editor/Timeline";

const loud = (n: number, v: number) => new Uint8Array(n).fill(v);

describe("The line editor's waveform is drawn as bars, like dubbing (DUB-29)", () => {
  it("bars 3px wide with a 1px gap between them, across the part in view", () => {
    const bars = waveBars(loud(1000, 255), 1, 0, 40);
    expect(bars.map((b) => b.x)).toEqual([0, 4, 8, 12, 16, 20, 24, 28, 32, 36]);
    expect(bars.every((b) => b.w === 3)).toBe(true);
  });

  it("silence rests at 2px, the loudest fills the track, centred in it", () => {
    expect(waveBars(loud(100, 0), 1, 0, 8).map((b) => b.h)).toEqual([2, 2]);
    const [b] = waveBars(loud(100, 255), 1, 0, 4);
    expect(b.h).toBe(26);
    expect(b.y).toBe(1);
  });

  it("each bar is its time's loudest moment", () => {
    // 50 values a second at 50 px a second: one value per px.
    const data = new Uint8Array(8);
    data[5] = 255;
    expect(waveBars(data, 50, 0, 8).map((b) => b.h)).toEqual([2, 26]);
  });

  it("bars keep their place in the timeline while it scrolls (no shimmer)", () => {
    const bars = waveBars(loud(1000, 128), 1, 6, 12);
    expect(bars.map((b) => b.x)).toEqual([2, 6, 10]);
  });
});
