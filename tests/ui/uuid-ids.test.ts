// DUB-60: character and line ids are UUIDs everywhere, also in a browser without crypto.randomUUID.
import { afterEach, describe, expect, it, vi } from "vitest";
import { addLine, newId } from "../../client/ui/src/features/editor/script";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("ids the line editor makes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("are version 4 UUIDs", () => {
    expect(newId()).toMatch(V4);
  });

  // AC6
  it("are version 4 UUIDs without crypto.randomUUID too", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (b: Uint8Array) => real.getRandomValues(b) });
    const [a, b] = [newId(), newId()];
    expect(a).toMatch(V4);
    expect(b).toMatch(V4);
    expect(a).not.toBe(b);
    const added = addLine({ characters: [], lines: [] }, 0, 1000, null);
    expect(added?.[1].id).toMatch(V4);
  });
});
