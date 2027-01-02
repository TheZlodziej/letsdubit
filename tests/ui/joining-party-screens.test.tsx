// DUB-220: the joining and party screens Jakub accepted on 2 January (U14 to U25, U27, U29 to U33).
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { ExportScreen } from "../../client/ui/src/features/export/ExportScreen";
import { useExport } from "../../client/ui/src/features/export/useExport";
import { askAgainIn } from "../../client/ui/src/features/notifications/leftParty";
import { PlayerProgress } from "../../client/ui/src/features/session/PlayerProgress";
import { SessionScreen, everyoneDone } from "../../client/ui/src/features/session/SessionScreen";
import { PLAYER_IDLE } from "../../client/ui/src/features/player/usePlayer";
import type { LobbyView, PlayerView } from "../../client/ui/src/ports";
import { browser, desktopPlayer, FakeExport, hostingDesktop, IDLE, JAKUB } from "./fakes/platform";
import { onPhone } from "./fakes/phone";

const ROLES = [
  { name: "Shaman", colour: "#FF9F5A", lines: 2, playedBy: "Ola", kept: 2 },
  { name: "Sintel", colour: "#F57BC1", lines: 2, playedBy: "Sam", kept: 0 },
  { name: "Scales", colour: "#4FD6B8", lines: 3, playedBy: "Max", kept: 2 },
];
const PEOPLE = [
  { peer: 1, name: "Sam", device: "browser" as const, connected: true },
  { peer: 2, name: "Max", device: "browser" as const, connected: true },
];
const PARTY = { status: "joined" as const, code: "KXR-428", name: "Sam", me: 1, hostName: "Ola", people: PEOPLE, roles: ROLES, project: "Sintel", clips: [{ character: "Sintel", count: 2 }] };
const clip = (id: string, startMs: number, text: string) => ({ line: { id, character: "Sintel", startMs, endMs: startMs + 1000, text }, leadMs: 1000, url: `blob:${id}` });
const CLIPS = [clip("1", 2_000, "Thank you."), clip("2", 6_000, "A dragon.")];
/** A game that is over: who played is known. */
const OVER = { recording: false, played: ROLES, hostInLobby: false };
const BACK = { hostInLobby: true };

const bar = () => document.querySelector(".footer-status")!.textContent;
const pops = () => document.querySelector<HTMLElement>(".pops")!;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const phoneMessage = (text: string) => [...document.querySelectorAll<HTMLElement>(".ph-msg")].find((m) => m.textContent!.includes(text));

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, ""); });

async function join(where: "browser" | "desktop", ...views: Partial<PlayerView>[]) {
  const d = where === "browser" ? browser("KXR-428", "Sam") : desktopPlayer();
  d.player.clipFiles = CLIPS;
  render(<App platform={d.platform} />);
  if (where === "desktop") fireEvent.click(await screen.findByRole("link", { name: "Play" }));
  await act(async () => d.player.emit(PARTY));
  for (const v of views) await act(async () => d.player.emit(v));
  return d;
}
const WHERE = ["browser", "desktop"] as const;

describe("U14, U22: a party the app left open", () => {
  const LEFT = { project: "a", code: "KXR-428", people: ["Sam", "Max"] };
  async function start(left: NonNullable<ReturnType<typeof hostingDesktop>["host"]["left"]>, fakeTime = false) {
    const d = hostingDesktop(JAKUB);
    d.host.left = left;
    if (fakeTime) vi.useFakeTimers();
    render(<App platform={d.platform} />);
    await act(async () => { await (fakeTime ? vi.advanceTimersByTimeAsync(10) : Promise.resolve()); });
    return d;
  }

  it("without internet a notification says so, and the question comes once the server answers", async () => {
    const d = await start({ ...LEFT, answered: false }, true);
    expect(pops().textContent).toContain("Your party KXR-428 may still be open.");
    expect(pops().textContent).toContain("There is no internet connection. Once it's back, the app asks if you want to open it again.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(pops().textContent).toContain("may still be open");
    d.host.left = { ...LEFT, answered: true };
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByRole("alertdialog", { name: "Open your party again?" })).toBeTruthy();
    expect(pops().textContent).toBe("");
  });

  it("asks less and less often, at most once a minute", () => {
    expect([0, 1, 2, 3, 4, 20].map(askAgainIn)).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
  });

  it("Escape leaves a notification with who waits, and Open again", async () => {
    const d = await start(LEFT);
    await screen.findByRole("alertdialog", { name: "Open your party again?" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(pops().textContent).toContain("Your party KXR-428 is still open.");
    expect(pops().textContent).toContain("Sam and Max are waiting for you.");
    expect(d.host.leftCalls).toEqual([]);
    fireEvent.click(within(pops()).getByRole("button", { name: "Open again" }));
    await waitFor(() => expect(d.host.leftCalls).toEqual(["reopen"]));
    expect(pops().textContent).not.toContain("still open");
  });

  it("goes once another party is hosted", async () => {
    const d = await start(LEFT);
    await screen.findByRole("alertdialog");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(pops().textContent).toContain("still open"));
    await act(async () => d.host.emit({ status: "open", code: "PSG-426" }));
    expect(pops().textContent).not.toContain("still open");
  });
});

describe.each(WHERE)("the lobby after a game (%s)", (where) => {
  it("U15: the host went back without exporting, and so do the players", async () => {
    const d = await join(where, { recording: true }, OVER);
    await screen.findByText("Waiting for the host to export.");
    await act(async () => d.player.emit(BACK));
    await screen.findByRole("complementary", { name: "Party" });
    expect(bar()).toContain("Ola went back to the lobby without exporting, so there is no video.");
    expect(bar()).toContain("Waiting for Ola to start.");
    // The next game is another one.
    await act(async () => d.player.emit({ recording: true, played: [] }));
    await act(async () => d.player.emit({ recording: false, cancelled: true }));
    expect(bar()).not.toContain("without exporting");
  });

  it("with a video there, they stay on Result", async () => {
    const d = await join(where, { recording: true }, OVER, { result: { got: 2, of: 2 } }, BACK);
    expect(screen.getByRole("complementary", { name: "Download" })).toBeTruthy();
    expect(bar()).toBe("Ola is back in the lobby and waiting for you.Finished.");
    expect(pops().textContent).not.toContain("back in the lobby");
    // U27: what is next.
    expect(button("Back to lobby").className).toContain("pri");
    await act(async () => d.player.emit({ hostInLobby: false }));
    expect(button("Back to lobby").className).not.toContain("pri");
  });
});

describe("the lobby", () => {
  it("U15: isn't said to who wasn't in that game", async () => {
    await join("browser", { ...BACK, recording: false, name: "Zoe", played: ROLES });
    expect(bar()).toBe("Waiting for Ola to start.");
  });

  it("U16: after a reload during the export, what comes", async () => {
    const d = await join("browser", OVER);
    expect(bar()).toBe("Waiting for Ola to export. The video comes here.");
    await act(async () => d.player.emit({ exportingAgain: true }));
    expect(bar()).toBe("Ola is exporting again. The new video comes here.");
    await act(async () => d.player.emit({ exportingAgain: false, resultFailed: true }));
    expect(bar()).toBe("Ola exported the video, but failed to send it. Waiting for Ola to send it again.");
    await act(async () => d.player.emit(BACK));
    expect(bar()).toContain("Ola exported the video, but failed to send it.");
    expect(bar()).toContain("Waiting for Ola to start.");
  });

  it("U20: loaded again while the host is away", async () => {
    await join("browser", { hostAway: true, roles: [], project: "" });
    const cast = within(screen.getByRole("main", { name: "Cast" }));
    expect(cast.getByText("The project and the cast come back with Ola.")).toBeTruthy();
    expect(cast.queryByText("Not picked yet")).toBeNull();
    expect(cast.queryByText("Project")).toBeNull();
    expect(screen.getByText("Sam (you)")).toBeTruthy();
    expect(screen.getByText("Max")).toBeTruthy();
    expect(bar()).toBe("Ola lost connection. Waiting for them to come back.");
  });

  it.each([
    ["server_lost", {}, "The party ended because the connection to the server was lost.", "err"],
    ["host_lost", {}, "The party ended because Ola lost connection.", "err"],
    ["lobby_closed", { recording: true }, "Ola closed the party, so this game has no video.", "info"],
    ["lobby_closed", { ...OVER }, "Ola closed the party, so this game has no video.", "info"],
    ["lobby_closed", {}, "Ola closed the party.", "info"],
  ] as const)("U21: says why the party ended: %s %j", async (ended, before, text, kind) => {
    await join("browser", before, { status: "ended", ended });
    expect(bar()).toBe(text);
    expect(document.querySelector(".message")!.getAttribute("data-kind")).toBe(kind);
    expect(button("Join another party").className).toContain("pri");
  });

  it.each(WHERE)("U31: joined from another tab, this one offers to take the place back (%s)", async (where) => {
    const d = await join(where, { status: "ended", ended: "replaced" });
    expect(bar()).toBe("You joined from another tab or device, so this one left the party.");
    expect(screen.queryByRole("button", { name: "Join another party" })).toBeNull();
    fireEvent.click(button("Use this one"));
    expect(d.player.joins.at(-1)).toMatchObject({ code: "KXR-428", name: "Sam" });
  });

  it.each(WHERE)("U24: the project file goes on downloading and is saved (%s)", async (where) => {
    const file = { name: "Sintel.dubit", size: 5, getting: null, saved: false };
    const d = await join(where, { recording: true }, OVER, { result: { got: 2, of: 2 }, projectFile: file });
    fireEvent.click(button("Download Sintel.dubit"));
    await act(async () => d.player.emit({ projectFile: { ...file, getting: { got: 45, of: 100 } } }));
    fireEvent.click(button("Back to lobby"));
    await screen.findByRole("complementary", { name: "Party" });
    expect(bar()).toContain("Downloading the project file, 45%");
    expect(bar()).toContain("Waiting for Ola to start.");
    await act(async () => d.player.emit({ projectFile: { ...file, saved: true } }));
    await waitFor(() => expect(d.player.savedProject).toEqual(["Sintel.dubit"]));
    expect(bar()).not.toContain("Downloading");
  });

  it("U24: when it stops, why, with Try again", async () => {
    const d = await join("browser", { projectFile: { name: "Sintel.dubit", size: 5, getting: null, saved: false, cut: true } });
    expect(bar()).toContain("Failed to download the project file because the connection was lost.");
    fireEvent.click(button("Try again"));
    expect(d.player.projectWants).toBe(1);
  });
});

describe("Progress", () => {
  const script = { characters: [{ id: "a", name: "Shaman", colour: "#FF9F5A" }, { id: "b", name: "Scales", colour: "#4FD6B8" }],
    lines: [1, 2, 3, 4].map((n) => ({ id: `${n}`, character: n === 1 ? "a" : "b", startMs: n, endMs: n + 1, text: "" })) };
  const host = (cast: LobbyView["cast"]): LobbyView => ({ ...IDLE, status: "open", code: "KXR-428", recording: true, players: [{ peer: 1, name: "Sam", device: "browser", connected: true, inLobby: false } as never], cast });
  const row = (name: string) => screen.getByRole("row", { name });
  const show = (v: LobbyView) => render(<SessionScreen view={v} script={script} hostName="Ola" onRecord={() => {}} onEnd={() => {}} onCancel={() => {}} />);

  it("U17: who left stays, and their lines count in the total; nobody waits for them", () => {
    const v = host([{ id: "a", part: { kind: "host" }, kept: 1, missing: 0 }, { id: "b", part: { kind: "original" }, left: "Max", kept: 2, missing: 1 }]);
    show(v);
    expect(row("Scales").textContent).toContain("Max (left)");
    expect(row("Scales").textContent).toContain("2 / 3");
    expect(row("Scales").querySelector("[data-status=left]")!.textContent).toBe("Left");
    expect(document.querySelector(".kept-total")!.textContent).toBe("3 / 4 saved");
    expect(bar()).toBe("");
    expect(everyoneDone(v, script)).toBe(true);
  });

  it("U17: for the players too", () => {
    render(<PlayerProgress view={{ ...PLAYER_IDLE, ...PARTY, recording: true, roles: [ROLES[0], { ...ROLES[2], playedBy: null, left: "Max" }] }} onRecord={() => {}} />);
    expect(row("Scales").textContent).toContain("Max (left)");
  });

  it("U19: a player's takes on their way", () => {
    render(<PlayerProgress view={{ ...PLAYER_IDLE, ...PARTY, recording: true, roles: [{ ...ROLES[1], kept: 2 }], sending: ["Sintel"] }} onRecord={() => {}} />);
    expect(row("Sintel").querySelector("[data-status=sendingTakes]")!.textContent).toBe("Sending…");
    expect(row("Sintel").textContent).toContain("2 / 2");
  });

  it("U25: a host without a character reads only who they wait for", () => {
    show(host([{ id: "a", part: { kind: "player", name: "Sam" }, kept: 0 }, { id: "b", part: { kind: "original" } }]));
    expect(bar()).toBe("Waiting for Sam.");
  });
});

describe("U18: the video couldn't be sent", () => {
  const Page = ({ exporter, notSent }: { exporter: FakeExport; notSent?: boolean }) => {
    const game = useExport({ exporter, notify: () => {}, shown: () => true });
    return <ExportScreen project="a" exporter={exporter} game={game} sharing arrived={false} notSent={notSent} onLobby={() => {}} />;
  };

  it("says why, and sends it again without exporting", async () => {
    const exporter = new FakeExport();
    exporter.sent = false;
    exporter.notSent = "@disk_full";
    const { rerender } = render(<Page exporter={exporter} />);
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(button("Export"));
    await act(async () => exporter.finish!("/videos/Sintel"));
    expect(bar()).toContain("Failed to send it to the players because your disk is full.");
    expect(bar()).toContain("Saved to");
    exporter.sent = true; exporter.notSent = null;
    await act(async () => fireEvent.click(button("Send again")));
    expect(exporter.sendsAgain).toEqual(["/videos/Sintel"]);
    expect(exporter.runs).toHaveLength(1);
    expect(bar()).not.toContain("Failed");
    expect(bar()).toContain("Sending to the players…");
    // It stopped on its way.
    rerender(<Page exporter={exporter} notSent />);
    expect(bar()).toContain("Failed to send it to the players.");
  });

  it.each([
    [{ resultFailed: true }, "Ola exported the video, but failed to send it. Waiting for Ola to send it again."],
    [{ exportingAgain: true }, "Ola is exporting again. The new video comes here."],
  ])("U18, U32: players read on Result what they wait for: %j", async (v, text) => {
    await join("browser", { recording: true }, OVER, v);
    expect(within(screen.getByRole("main", { name: "Dubbed video" })).getByText(text)).toBeTruthy();
  });
});

describe("Record", () => {
  async function record(where: "browser" | "desktop" = "browser") {
    const d = await join(where, { recording: true, game: 1 });
    await waitFor(() => expect(button("Record your lines").disabled).toBe(false));
    fireEvent.click(button("Record your lines"));
    await waitFor(() => expect(document.querySelectorAll(".rec-ln")).toHaveLength(2));
    return d;
  }
  const current = () => document.querySelector('.rec-ln[aria-current="step"]')!.textContent;

  it("U23: says itself what is wrong with the party", async () => {
    const d = await record();
    await act(async () => d.player.emit({ hostAway: true }));
    expect(bar()).toBe("Ola lost connection. Your takes are sent once they're back.");
    expect(pops().textContent).toBe("");
    await act(async () => d.player.emit({ hostAway: false, status: "reconnecting" }));
    expect(bar()).toBe("No connection. Your takes are kept on this computer and sent later.");
    await act(async () => d.player.emit({ status: "joined", hostDiskFull: true }));
    expect(bar()).toBe("Ola's disk is full, so new takes aren't saved.");
  });

  it.each(WHERE)("U30: a take that isn't saved is named, and Open line goes to it (%s)", async (where) => {
    const d = await record(where);
    expect(current()).toContain("Thank you.");
    await act(async () => d.player.emit({ hostDiskFull: true, lost: ["2"], lostTexts: ["A dragon."] }));
    expect(bar()).toBe("“A dragon.” isn't saved because Ola's disk is full.Open line");
    expect(pops().textContent).toBe("");
    fireEvent.click(button("Open line"));
    expect(current()).toContain("A dragon.");
  });

  it.each(WHERE)("U30: from another screen too; it goes once the take is saved (%s)", async (where) => {
    const d = await record(where);
    fireEvent.click(button(/^Progress/));
    await screen.findByRole("table", { name: "Progress" });
    const lost = { hostDiskFull: true, lost: ["2"], lostTexts: ["A dragon."] };
    await act(async () => d.player.emit(lost));
    fireEvent.click(within(pops()).getByRole("button", { name: "Open line" }));
    await waitFor(() => expect(current()).toContain("A dragon."));
    // Only once: Record opens where you were the next time.
    fireEvent.click(button(/^Progress/));
    await screen.findByRole("table", { name: "Progress" });
    await act(async () => d.player.emit({ lost: [], lostTexts: [] }));
    await act(async () => d.player.emit(lost));
    expect(pops().textContent).toContain("A dragon.");
    await act(async () => d.player.emit({ lost: [], lostTexts: [], hostDiskFull: false }));
    expect(pops().textContent).not.toContain("A dragon.");
  });
});

describe("on a phone", () => {
  beforeEach(() => onPhone());

  it("U23: Record says that there is no connection, and it can be closed", async () => {
    const d = await join("browser", { recording: true, game: 1 });
    fireEvent.click(button("Record your lines"));
    await screen.findByLabelText("Line 1 of 2");
    await act(async () => d.player.emit({ status: "reconnecting" }));
    const said = phoneMessage("No connection. Your takes are kept on this phone and sent later.")!;
    expect(said.getAttribute("data-kind")).toBe("back");
    expect(document.querySelectorAll(".ph-msg")).toHaveLength(1);
    fireEvent.click(within(said).getByRole("button", { name: "Dismiss" }));
    expect(document.querySelector(".ph-msg")).toBeNull();
  });

  it("U23: the lobby says once that the host cancelled the game", async () => {
    await join("browser", { recording: true, game: 1 }, { recording: false, cancelled: true });
    expect([...document.querySelectorAll(".ph-msg")].map((m) => m.textContent)).toEqual(["Ola cancelled the game."]);
  });

  it("U27: the big button is Back to lobby once there is nothing to download", async () => {
    const d = await join("browser", { recording: true }, OVER);
    expect(document.querySelector(".ph-big")!.textContent).toBe("Download");
    vi.useFakeTimers();
    await act(async () => d.player.emit(BACK));
    // A phone stays on Result.
    expect(screen.getByText("Ola went back without exporting, so there is no video.")).toBeTruthy();
    expect(document.querySelector(".ph-big")!.textContent).toBe("Back to lobby");
    expect(document.querySelector(".ph-end")!.textContent).toBe("Download");
    // It's information, but stays until it's closed.
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(phoneMessage("Ola is back in the lobby and waiting for you.")).toBeTruthy();
  });

  it("U27: with a video, after it was downloaded", async () => {
    const d = browser("KXR-428", "Sam");
    d.player.files = { video: "blob:v", subtitles: "blob:s", zip: { name: "Sintel.zip", size: 1024 } };
    render(<App platform={d.platform} />);
    for (const v of [PARTY, { recording: true }, OVER, { result: { got: 2, of: 2 } }, BACK]) await act(async () => d.player.emit(v));
    const big = () => document.querySelector(".ph-big")!.textContent;
    expect(big()).toBe("Download");
    await waitFor(() => expect(button("Download Sintel.zip").disabled).toBe(false));
    await new Promise((r) => setTimeout(r, 650));
    await act(async () => fireEvent.click(button("Download Sintel.zip")));
    expect(d.player.savedResult).toEqual(["zip"]);
    expect(big()).toBe("Back to lobby");
  });

  it("two buttons at the side of the big one don't lie over each other", () => {
    expect(readFileSync("client/ui/src/components/phone/phone.css", "utf8")).toMatch(/\.ph-end\[data-left\]\{left:8px;right:auto\}/);
  });
});

describe("Join", () => {
  it("U29: a Local party that can't be reached, with the address to accept the warning at", async () => {
    const b = browser();
    render(<App platform={b.platform} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Local" }));
    fireEvent.change(screen.getByLabelText("Server address"), { target: { value: "192.168.1.20" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Sam" } });
    await waitFor(() => expect(button("Join party").disabled).toBe(false));
    fireEvent.click(button("Join party"));
    await act(async () => b.player.emit({ status: "unreachable" }));
    expect(bar()).toBe("Failed to reach 192.168.1.20. Check the address, or open https://192.168.1.20:6767 and accept the warning there.");
    expect(screen.getByRole("link", { name: "https://192.168.1.20:6767" }).getAttribute("href")).toBe("https://192.168.1.20:6767");
  });
});
