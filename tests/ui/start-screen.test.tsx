// AC1, AC2: the start screen both entry points show is the Let's dub it! wordmark.
import { render, screen } from "@testing-library/react";
import { StartScreen } from "../../client/ui/src/features/start/StartScreen";

describe("StartScreen", () => {
  it("shows the Let's dub it! wordmark", () => {
    render(<StartScreen />);
    expect(screen.getByRole("heading", { name: "Let's dub it!" })).toBeTruthy();
  });

  it("draws the logo mark as decoration, not as content", () => {
    const { container } = render(<StartScreen />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });
});
