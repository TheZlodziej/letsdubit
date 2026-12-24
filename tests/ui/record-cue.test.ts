// DUB-11: when a take starts and stops, and which line comes next.
import { describe, expect, it } from "vitest";
import { countdown, cue, firstLine, nextLine, PRE_ROLL_MS, TAIL_MS } from "../../client/ui/src/features/record/cue";
import type { LineTake, TakeState } from "../../client/ui/src/ports";

const lt = (line: string, state: TakeState): LineTake => ({ line, state, startMs: null, offsetMs: 0, number: null, previous: [] });

describe("Cue (DUB-11)", () => {
  it("plays 3 s before the line, records from its start and stops 1 s after its end", () => {
    expect([PRE_ROLL_MS, TAIL_MS]).toEqual([3000, 1000]);
    expect(cue({ startMs: 10_000, endMs: 12_000 })).toEqual({ fromMs: 7_000, recordMs: 10_000, stopMs: 13_000 });
  });

  it("starts at 0:00 when the line is sooner than the pre-roll", () => {
    expect(cue({ startMs: 1_200, endMs: 2_000 })).toEqual({ fromMs: 0, recordMs: 1_200, stopMs: 3_000 });
  });

  it("counts 3, 2, 1 down to the line's start, and nothing outside the countdown", () => {
    const c = cue({ startMs: 10_000, endMs: 12_000 });
    expect(countdown(c, 7_000)).toBe(3);
    expect(countdown(c, 7_999)).toBe(3);
    expect(countdown(c, 8_000)).toBe(2);
    expect(countdown(c, 9_500)).toBe(1);
    expect(countdown(c, 10_000)).toBeNull();
    expect(countdown(c, 6_000)).toBeNull();
    // Less than 3 s of video before the line: the count starts before the video does (DUB-100).
    const early = cue({ startMs: 1_200, endMs: 2_000 });
    expect([countdown(early, -1_800), countdown(early, 0), countdown(early, -1_801)]).toEqual([3, 2, null]);
  });
});

describe("Next line (DUB-11)", () => {
  it("opens on the first line without a kept take", () => {
    expect(firstLine([lt("a", "kept"), lt("b", "later"), lt("c", "todo")])).toBe("b");
    expect(firstLine([lt("a", "kept"), lt("b", "kept")])).toBe("a");
    expect(firstLine([])).toBeNull();
  });

  it("goes to the next line still to do after this one, then from the top, leaving flagged lines till last", () => {
    const all = [lt("a", "todo"), lt("b", "kept"), lt("c", "later"), lt("d", "moved"), lt("e", "kept")];
    expect(nextLine(all, "b")).toBe("d");
    expect(nextLine(all, "d")).toBe("a");
    expect(nextLine([lt("a", "kept"), lt("b", "kept"), lt("c", "later")], "b")).toBe("c");
    expect(nextLine([lt("a", "kept"), lt("b", "kept")], "b")).toBeNull();
  });
});
