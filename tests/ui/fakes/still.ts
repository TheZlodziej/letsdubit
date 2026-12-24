import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";

/** Presses Record on a line at the video's start and lets the 3 seconds on the still first frame pass (DUB-100). */
export function recordAfterStill(button: HTMLElement) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  try {
    fireEvent.click(button);
    act(() => { vi.advanceTimersByTime(3000); });
  } finally {
    vi.useRealTimers();
  }
}
