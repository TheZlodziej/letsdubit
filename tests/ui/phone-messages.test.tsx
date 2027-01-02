// DUB-221 (Jakub, 2 Jan): messages on a phone lie on top of the video, and every one can be closed.
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { ClipFile, PlayerView } from "../../client/ui/src/ports";
import { browser } from "./fakes/platform";
import { onPhone } from "./fakes/phone";

const CLIPS: ClipFile[] = [{ line: { id: "1", character: "Vela", startMs: 5_000, endMs: 7_000, text: "All hands on deck!" }, url: "blob:1", leadMs: 3_000 }];
const LOBBY: Partial<PlayerView> = {
  status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Pilot", clips: [{ character: "Vela", count: 1 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Sam", kept: 0, takes: 0 }],
  people: [{ peer: 2, name: "Sam", device: "browser", connected: true }],
};
const ZOE = [...LOBBY.people!, { peer: 4, name: "Zoe", device: "browser" as const, connected: true }];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const message = (text: string) => [...document.querySelectorAll<HTMLElement>(".ph-msg")].find((m) => m.textContent!.includes(text));
const close = (text: string) => fireEvent.click(within(message(text)!).getByRole("button", { name: "Dismiss" }));
const css = readFileSync("client/ui/src/components/phone/phone.css", "utf8");

beforeEach(() => {
  onPhone();
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });

async function record(set?: (b: ReturnType<typeof browser>) => void) {
  const b = browser("KXR-428", "Sam");
  b.player.clipFiles = CLIPS;
  set?.(b);
  render(<App platform={b.platform} />);
  await act(async () => b.player.emit(LOBBY));
  await act(async () => b.player.emit({ recording: true, game: 1 }));
  press("Record your lines");
  await screen.findByLabelText("Line 1 of 1");
  return b;
}

describe("messages on a phone", () => {
  it("a problem has a close button, and is under the bell once it's closed", async () => {
    await record((b) => { b.mic.state = "blocked"; });
    await waitFor(() => expect(message("The microphone is blocked.")).toBeTruthy());
    close("The microphone is blocked.");
    expect(document.querySelector(".ph-msg")).toBeNull();
    press("Notifications");
    expect(screen.getByRole("dialog", { name: "Notifications" }).textContent).toContain("The microphone is blocked.");
  });

  it("what happens in the party shows over Record; information goes by itself, a problem stays until it's closed or solved", async () => {
    const b = await record();
    vi.useFakeTimers();
    await act(async () => b.player.emit({ people: ZOE }));
    await act(async () => b.player.emit({ hostAway: true }));
    expect(message("Zoe joined")).toBeTruthy();
    expect(document.querySelector(".ph-msg")!.textContent).toContain("Ola lost connection.");
    act(() => { vi.advanceTimersByTime(5_100); });
    expect(message("Zoe joined")).toBeUndefined();
    expect(message("Ola lost connection.")).toBeTruthy();
    await act(async () => b.player.emit({ hostAway: false }));
    expect(message("Ola lost connection.")).toBeUndefined();
    close("Ola is back.");
    expect(document.querySelector(".ph-msg")).toBeNull();
  });

  it("at most two at once: the next one comes when one is closed", async () => {
    const b = await record((x) => { x.mic.state = "blocked"; });
    await waitFor(() => expect(message("The microphone is blocked.")).toBeTruthy());
    await act(async () => b.player.emit({ hostAway: true }));
    await act(async () => b.player.emit({ hostDiskFull: true }));
    expect(document.querySelectorAll(".ph-msg")).toHaveLength(2);
    expect(message("Ola lost connection.")).toBeUndefined();
    close("The microphone is blocked.");
    expect(message("Ola lost connection.")).toBeTruthy();
  });

  it("Progress says itself who is away, so it isn't said twice", async () => {
    const b = await record();
    press("Back");
    await screen.findByRole("heading", { name: "Progress" });
    await act(async () => b.player.emit({ hostAway: true }));
    expect(screen.getByText(/Ola lost connection\. Waiting/)).toBeTruthy();
    expect(document.querySelector(".ph-msg")).toBeNull();
  });

  it("during a take only problems show", async () => {
    const b = await record();
    await waitFor(() => expect(button("Record").disabled).toBe(false));
    press("Record");
    await act(async () => b.player.emit({ people: ZOE }));
    await act(async () => b.player.emit({ hostAway: true }));
    expect(message("Zoe joined")).toBeUndefined();
    expect(message("Ola lost connection.")).toBeTruthy();
    expect(within(message("Ola lost connection.")!).queryByRole("button", { name: "Lobby" })).toBeNull();
    press("Stop");
    expect(message("Zoe joined")).toBeTruthy();
  });

  it("lie on top of the video, upright and sideways, and elsewhere under the top bar", () => {
    expect(css).toMatch(/\.ph :is\(\.ph-rec,\.ph-result\)>\.ph-msgs\{position:absolute;z-index:2;inset:48px 0 auto/);
    const sideways = css.slice(css.indexOf("@media (max-height:500px)"));
    expect(sideways).toMatch(/\.ph :is\(\.ph-rec,\.ph-result\)>\.ph-msgs\{grid-area:1\/1\/2\/2;inset:0 0 auto/);
    expect(document.querySelector(".ph-dock + .ph-msgs")).toBeNull();
  });
});
