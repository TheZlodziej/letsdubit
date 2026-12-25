// DUB-137: the bar under Record measured its messages after every frame and set the same value again each time. In the
// countdown React then warned "Maximum update depth exceeded" (found in the Linux app, 25 Dec).
import { act, render } from "@testing-library/react";
import { useState } from "react";
// @ts-expect-error the root has no types for it
import { flushSync } from "react-dom";
import { expect, it, vi } from "vitest";
import { StatusBar } from "../../client/ui/src/components/StatusBar";

it("a bar drawn every frame doesn't set the same value again, so React has nothing to warn about", async () => {
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  let frame = (_: number) => {};
  function Screen() {
    const [n, setN] = useState(0);
    frame = setN;
    return <StatusBar lead={<span>{n}</span>} messages={[]} />;
  }
  render(<Screen />);
  // The messages stop fitting for a moment, as when Stop takes the buttons' place: from then on every same value counted.
  const wide = vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(500);
  act(() => frame(-1));
  wide.mockRestore();
  // Frame after frame, with no rest in between: act would let React finish each one.
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const was = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = false;
  for (let n = 1; n <= 200; n++) flushSync(() => frame(n));
  env.IS_REACT_ACT_ENVIRONMENT = was;
  expect(said.mock.calls.map((c) => String(c[0])).filter((t) => t.includes("Maximum update depth"))).toEqual([]);
  said.mockRestore();
});
