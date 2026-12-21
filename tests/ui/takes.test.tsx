// DUB-12: recording starts for everyone; players' kept takes go to the host; everyone sees progress.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { PlayerLobby } from "../../client/ui/src/features/player/PlayerLobby";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { desktopPlayer, FakeMic, FakeTakes, hostingDesktop, JAKUB, PLAYER_IDLE } from "./fakes/platform";
import type { Platform } from "../../client/ui/src/ports";
import type { Mic } from "../../client/ui/src/features/player";
import { choose, optionsOf } from "./fakes/select";
import { hostParty } from "./fakes/play";

const SCRIPT = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#F57BBE" }],
  lines: [
    { id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" },
    { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" },
    { id: "3", character: "b", startMs: 4000, endMs: 5000, text: "No" },
  ],
};
const OLA = { peer: 1, name: "Ola", device: "desktop" as const, connected: true, micReady: true };
const ALL = { sent: 2, failed: 0, total: 2 };

async function lobby(more: Partial<Platform> = {}) {
  const base = hostingDesktop(JAKUB, "online");
  const d = { ...base, platform: { ...base.platform, ...more } };
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = SCRIPT;
  render(<App platform={d.platform} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
  return d;
}
const start = () => screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;

describe("Start recording (DUB-12)", () => {
  // Every character has a part from the start now: the original voice (Jakub, 19 Dec 21:14).
  it("is off until every player has their clips", async () => {
    const d = await lobby();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 1, failed: 0, total: 2 } },
      { id: "b", part: { kind: "original" }, clips: { sent: 0, failed: 0, total: 1 } },
    ] }));
    await waitFor(() => expect(start().disabled).toBe(true));
    await waitFor(() => expect(start().title).toBe("Waiting for clips to reach the players"));
    act(() => d.host.emit({ cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: ALL },
      { id: "b", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 } },
    ] }));
    await waitFor(() => expect(start().disabled).toBe(false));
  });

  it("starts recording and opens Progress with each character's kept takes", async () => {
    const d = await lobby();
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: ALL, kept: 1 },
      { id: "b", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 },
    ] }));
    await waitFor(() => expect(start().disabled).toBe(false));
    fireEvent.click(start());
    expect(d.host.recordingStarts).toBe(1);
    const vela = await screen.findByRole("row", { name: /Vela/ });
    expect(within(vela).getByText("Ola")).toBeTruthy();
    expect(within(vela).getByText("1 / 2")).toBeTruthy();
    const bolt = screen.getByRole("row", { name: /Bolt/ });
    expect(within(bolt).getByText("Jakub (you)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Record your lines" })).toBeTruthy();
  });
});

describe("Players record (DUB-12)", () => {
  it("Record opens once the host starts, with my lines from the clips", async () => {
    const d = desktopPlayer();
    d.player.clipFiles = [{ line: { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Go" }, leadMs: 2000, url: "asset://clips/2.mp4" }];
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Jakub", me: 1, hostName: "Marek", people: [], recording: false, roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Jakub" }] }));
    const rec = await screen.findByRole("link", { name: "Record" });
    expect(rec.getAttribute("aria-disabled")).toBe("true");
    act(() => d.player.emit({ recording: true }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Record" }).getAttribute("aria-disabled")).toBeNull());
    // Progress first (Jakub, 18 Dec 12:52: "should also start in it", DUB-38).
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    expect((await screen.findAllByText("Go")).length).toBeGreaterThan(0);
    expect((document.querySelector("video") as HTMLVideoElement).getAttribute("src")).toBe("asset://clips/2.mp4");
  });

  it("a kept take goes to the host, starting where it was moved to", async () => {
    const sent: [string, number][] = [];
    const t = new PartyTakes([{ id: "2", startMs: 2000, endMs: 3000 }], (line, at) => { sent.push([line, at]); });
    await t.save("party", "2", 2100, { rate: 48000, samples: new Float32Array(10) });
    await t.move("party", "2", 200);
    expect(sent).toEqual([]);
    const rows = await t.keep("party", "2");
    expect(rows.find((r) => r.line === "2")?.state).toBe("kept");
    expect(sent).toEqual([["2", 2300]]);
  });

  it("a player's take goes with their Normalize loudness, sent again when it changes after keeping (DUB-64)", async () => {
    const sent: [string, boolean][] = [];
    const t = new PartyTakes([{ id: "2", startMs: 2000, endMs: 3000 }], (line, _at, _rec, _tries, normalize) => { sent.push([line, normalize]); });
    await t.save("party", "2", 2100, { rate: 48000, samples: new Float32Array(10) }, false);
    expect((await t.keep("party", "2")).find((r) => r.line === "2")?.normalized).toBe(false);
    const rows = await t.normalize("party", "2", true);
    expect(rows.find((r) => r.line === "2")).toMatchObject({ state: "recorded", normalized: true });
    await t.keep("party", "2");
    expect(sent).toEqual([["2", false], ["2", true]]);
  });

  it("the cast shows how many lines each character has kept", () => {
    const mic = { state: "allowed", devices: [], device: null, level: 0, pick: () => {}, retry: () => {} } as unknown as Mic;
    render(<PlayerLobby view={{ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [OLA], recording: true,
      roles: [{ name: "Vela", colour: "#A98BFF", lines: 31, playedBy: "Ola", kept: 12 }] }} mic={mic} onAgain={() => {}} />);
    const vela = document.querySelector('[data-character="Vela"]') as HTMLElement;
    expect(within(vela).getByText("12 / 31")).toBeTruthy();
  });
});

// Jakub, 17 Dec 17:13: "I assigned different characters to player and the host got all of them anyway".
describe("The host records only their own characters (DUB-31)", () => {
  it("Record from Progress lists the host's lines, not the players'", async () => {
    const d = await lobby({ takes: new FakeTakes(), mic: new FakeMic() });
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: ALL, kept: 0 },
      { id: "b", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 },
    ] }));
    await waitFor(() => expect(start().disabled).toBe(false));
    fireEvent.click(start());
    act(() => d.host.emit({ recording: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    expect((await screen.findAllByText("No")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Hi")).toBeNull();
    expect(screen.queryByText("Go")).toBeNull();
  });

  async function recording() {
    const takes = new FakeTakes();
    takes.lines.a = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    const d = await lobby({ takes, mic: new FakeMic() });
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [OLA], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: ALL, kept: 0 },
      { id: "b", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 },
    ] }));
    await waitFor(() => expect(start().disabled).toBe(false));
    fireEvent.click(start());
    act(() => d.host.emit({ recording: true }));
    const go = await screen.findByRole("button", { name: "Record your lines" });
    // Starting cleared the takes.
    await waitFor(() => expect(takes.calls).toContain("clear"));
    takes.seed("a", "3", "recorded", 4000);
    fireEvent.click(go);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Retake/ })).toBeTruthy());
    return { ...d, takes };
  }

  // Regression, Jakub, 20 Dec 04:30: "after I finish the last line, the Next line button should switch to Finish
  // [Enter] ... This happens on web but not on desktop". The players' lines counted as the host's.
  it("after the host's last line the button is Finish, and goes to Progress", async () => {
    const d = await recording();
    expect(screen.getByText("0 left")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Next line/ })).toBeNull();
    expect((screen.getByRole("button", { name: /^Finish/ }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(await screen.findByRole("row", { name: /Vela/ })).toBeTruthy();
    expect(new Set(d.takes.calls.filter((c) => c.startsWith("keep")))).toEqual(new Set(["keep 3"]));
  });

  // Found with it: the script was saved with the host's lines only, which removed everyone else's.
  it("moving a line's start keeps the players' lines", async () => {
    const d = await recording();
    fireEvent.keyDown(screen.getByRole("slider", { name: "Line start" }), { key: "ArrowLeft" });
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
    expect(d.projects.saved[0].lines.map((l) => [l.id, l.startMs])).toEqual([["1", 0], ["2", 2000], ["3", 3900]]);
  });
});
