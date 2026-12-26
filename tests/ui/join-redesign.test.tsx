// DUB-35: Join a party redesign (Jakub, 18 Dec: "the join party screen (web app) should be remade
// so it looks cooler ... similar to what first login looks like on desktop"; "when user declines
// microphone usage, you should display that the app needs it and let him try again"; "remove the
// blocked/allowed label. Display disabled microphone input too"; "In app make it the same but just
// skip the graphic"; wizard steps "replace them with dashes").
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { card, openPlay } from "./fakes/play";
import { App } from "../../client/ui/src/App";
import { browser, desktop, desktopJoiner, FakeMic } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const joinBtn = () => screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement;

describe("Join a party redesign (DUB-35)", () => {
  it("AC1: the browser shows the form in one card, with no sidebar", async () => {
    const { container } = render(<App platform={browser("KXR-428").platform} />);
    await screen.findByLabelText("Lobby code");
    expect(screen.queryByRole("navigation", { name: "App" })).toBeNull();
    expect(container.querySelector("form.join-card")).toBeTruthy();
  });

  it("AC2: the desktop app shows the form (a card on Play since DUB-36)", async () => {
    render(<App platform={desktopJoiner().platform} />);
    await openPlay();
    expect(card("Join a party").getByLabelText("Server")).toBeTruthy();
  });

  it("AC3: the microphone has no Allowed label", async () => {
    render(<App platform={browser("KXR-428").platform} />);
    await screen.findByLabelText("Input level");
    expect(screen.queryByText("Allowed")).toBeNull();
  });

  it.each([
    ["blocked", "Let's dub it! needs your microphone to record your lines. Press the icon next to the address, allow it, then press Try again."],
    ["missing", "No microphone was found. Plug one in, then try again."],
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

  // Dashes at first; the redesign Jakub approved on 22 Dec names each step, with a number that becomes a tick.
  it("AC6: the setup steps show their names, a number, then a tick", async () => {
    const d = desktop(null);
    render(<App platform={{ ...d.platform, mic: new FakeMic() }} />);
    const list = await screen.findByRole("list", { name: "Setup steps" });
    const first = () => within(list).getAllByRole("listitem")[0];
    expect(first().textContent).toBe("1Profile");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Jakub" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(first().querySelector("[data-icon=check]")).toBeTruthy();
    expect(css).toMatch(/\.setup-steps>\[data-done\]>\.setup-n\{[^}]*color:var\(--ok\)/);
  });
});
