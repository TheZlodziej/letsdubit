// DUB-35: Join a party redesign (Jakub, 18 Dec: "the join party screen (web app) should be remade
// so it looks cooler ... similar to what first login looks like on desktop"; "when user declines
// microphone usage, you should display that the app needs it and let him try again"; "remove the
// blocked/allowed label. Display disabled microphone input too"; "In app make it the same but just
// skip the graphic"; wizard steps "replace them with dashes").
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktop, desktopJoiner, FakeMic } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/SplitForm.css"), "utf8");
const joinBtn = () => screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement;

describe("Join a party redesign (DUB-35)", () => {
  it("AC1: the browser shows the form next to the wizard picture, with no sidebar", async () => {
    const { container } = render(<App platform={browser("KXR-428").platform} />);
    await screen.findByLabelText("Lobby code");
    expect(screen.queryByRole("navigation", { name: "App" })).toBeNull();
    expect(container.querySelector(".split-art svg")).toBeTruthy();
  });

  it("AC2: the desktop app shows the form without the picture", async () => {
    const { container } = render(<App platform={desktopJoiner().platform} />);
    fireEvent.click(await screen.findByRole("link", { name: "Join a party" }));
    await screen.findByLabelText("Party server");
    expect(container.querySelector(".split-art")).toBeNull();
    expect(container.querySelector(".join-center")).toBeTruthy();
  });

  it("AC3: the microphone has no Allowed label", async () => {
    render(<App platform={browser("KXR-428").platform} />);
    await screen.findByLabelText("Input level");
    expect(screen.queryByText("Allowed")).toBeNull();
  });

  it.each([
    ["blocked", "Let's dub it! needs your microphone to record your lines."],
    ["missing", "No microphone found. Plug one in, then try again."],
  ] as const)("AC4: a %s mic shows a disabled picker and a red line, and Join party stays off", async (state, line) => {
    const b = browser("KXR-428", "Ola");
    b.mic.state = state;
    render(<App platform={b.platform} />);
    const msg = await screen.findByText(line);
    expect(msg.className).toContain("err");
    expect((screen.getByLabelText("Microphone") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Blocked")).toBeNull();
    expect(joinBtn().disabled).toBe(true);
  });

  it("AC5: Try again asks for the mic again and turns Join party on", async () => {
    const b = browser("KXR-428", "Ola");
    b.mic.state = "blocked";
    render(<App platform={b.platform} />);
    const again = await screen.findByRole("button", { name: "Try again" });
    b.mic.state = "allowed";
    fireEvent.click(again);
    await waitFor(() => expect(joinBtn().disabled).toBe(false));
    expect(b.mic.opened.length).toBeGreaterThan(1);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("AC6: wizard steps are dashes that keep their names", async () => {
    const d = desktop(null);
    render(<App platform={{ ...d.platform, mic: new FakeMic() }} />);
    const list = await screen.findByRole("list", { name: "Setup steps" });
    expect(within(list).getAllByRole("listitem")[0].textContent).toBe("Profile");
    // No numbers: the step markers are bars, and the names are for screen readers only.
    expect(css).not.toMatch(/counter\(wiz\)/);
    expect(css).toMatch(/\.wiz-steps li\{[^}]*height:4px/);
    expect(css).toMatch(/\.wiz-steps li>span\{[^}]*clip-path:inset\(50%\)/);
  });
});
