import { act, fireEvent, screen } from "@testing-library/react";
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

/** Presses Retake, which only takes the take away, and answers the Record button it turns into (DUB-185). */
export async function retake(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole("button", { name: /^Retake/ }));
  return screen.findByRole("button", { name: /^Record/ });
}
