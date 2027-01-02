// DUB-148 (Jakub, 25 Dec: "all look good, start implementing"): takes survive when a game goes wrong.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { hostNotes, playerNotes } from "../../client/ui/src/features/notifications/partyNotes";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { LobbyView, PlayerView, Project, Script } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeProjects, FakeTakes, FakeUpdates, hostingDesktop, IDLE, JAKUB } from "./fakes/platform";
import { hostParty, openPlay, card } from "./fakes/play";
import { choose } from "./fakes/select";

const PIRATES: Project = { id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#3FE0A0" }],
  lines: [
    { id: "1", character: "v", startMs: 5_000, endMs: 6_000, text: "Hold the course." },
    { id: "2", character: "b", startMs: 10_000, endMs: 11_000, text: "Seal it." },
    { id: "3", character: "b", startMs: 15_000, endMs: 16_000, text: "Go." },
  ],
};
const OLA = { peer: 1, name: "Ola", device: "desktop" as const, connected: true, inLobby: true };
const clips = (total: number) => ({ sent: total, failed: 0, total });
const CAST: LobbyView["cast"] = [
  { id: "v", part: { kind: "player", name: "Ola" }, clips: clips(1), kept: 1 },
  { id: "b", part: { kind: "host" }, clips: clips(2), kept: 0 },
];
const PLAYED = [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola", kept: 1, takes: 1 }, { name: "Bolt", colour: "#3FE0A0", lines: 2, playedBy: "Jakub", kept: 0, takes: 0 }];

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
/** The question once it has the focus: from then on it hears Escape. */
const question = async (name: string) => {
  const open = await screen.findByRole("alertdialog", { name });
  await waitFor(() => expect(open.contains(document.activeElement)).toBe(true));
  return open;
};
const rows = () => within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button");

function desktop() {
  const d = hostingDesktop(JAKUB, "online");
  const [exporter, takes] = [new FakeExport(), new FakeTakes()];
  d.projects.rows = [PIRATES];
  d.projects.scripts.a = SCRIPT;
  takes.lines.a = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  return { ...d, exporter, takes, platform: { ...d.platform, exporter, takes, mic: new FakeMic("allowed") } };
}

/** A party's game is on, on the host's Progress. */
async function game() {
  const d = desktop();
  render(<App platform={d.platform} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: CAST }));
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await screen.findByRole("table", { name: "Progress" });
  await screen.findByRole("button", { name: "Record your lines" });
  d.takes.seed("a", "1", "kept", 5_000);
  // The app ends whatever was on as it starts.
  return { ...d, ended: ends(d) };
}
const ends = (d: { takes: FakeTakes }) => d.takes.calls.filter((c) => c === "end").length;
/** The server gave the party up: the host session says so. */
const gone = (d: ReturnType<typeof desktop>) => act(() => d.host.emit({ status: "closed", code: null, players: [], recording: false, played: PLAYED }));

describe("11. The server is gone during a game", () => {
  it("from Progress: the host goes on alone, with the players' takes", async () => {
    const d = await game();
    gone(d);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(ends(d)).toBe(d.ended);
    expect(within(rows()[0]).getByRole("img").getAttribute("aria-label")).toBe("Saved");
    expect(await screen.findByText(/You can go on in Singleplayer/)).toBeTruthy();
    // On to Result, which still says who played whom.
    fireEvent.click(button(/^Finish early/));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    expect(screen.getByText("Ola")).toBeTruthy();
    expect(ends(d)).toBe(d.ended);
  });

  it("while recording: the line stays, and the take goes on", async () => {
    const d = await game();
    fireEvent.click(button("Record your lines"));
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[1]);
    gone(d);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows()[2].getAttribute("aria-current")).toBe("step");
  });

  it("on Result: it stays, to export", async () => {
    const d = await game();
    fireEvent.click(button("End recording"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    gone(d);
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.runs.map((r) => r.project)).toEqual(["a"]));
    expect(ends(d)).toBe(d.ended);
  });

  it("from another view the notification leads back to it", async () => {
    const d = await game();
    fireEvent.click(link("Library"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Keep recording" }));
    fireEvent.click(button("End recording"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(link("Library"));
    gone(d);
    fireEvent.click(await screen.findByRole("button", { name: "Result" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
  });

  it("without a game nothing goes on", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
    act(() => d.host.emit({ status: "closed", code: null, players: [] }));
    await waitFor(() => expect(ends(d)).toBe(2));
    expect(screen.getByRole("heading", { name: "Play" })).toBeTruthy();
    expect(screen.queryByText(/You can go on in Singleplayer/)).toBeNull();
  });
});

describe("12. The app crashed with a party open", () => {
  const start = async (left: { project: string | null } | null) => {
    const d = desktop();
    d.host.left = left;
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    return d;
  };
  const ask = () => question("Open your party again?");

  it("goes on with it, its project picked", async () => {
    const d = await start({ project: "a" });
    fireEvent.click(within(await ask()).getByRole("button", { name: "Open again" }));
    act(() => d.host.emit({ status: "open", players: [OLA] }));
    await waitFor(() => expect(d.host.castProjects.at(-1)).toBe("a"));
    expect(d.host.leftCalls).toEqual(["reopen"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("KXR-428", { selector: "#code" })).toBeTruthy();
  });

  it.each([["recording", "Progress"], ["ended", "Result"]] as const)("goes on with its game (%s) on %s", async (game, title) => {
    const d = desktop();
    d.host.left = { project: "a" };
    d.host.leftGame = game;
    render(<App platform={d.platform} />);
    fireEvent.click(within(await ask()).getByRole("button", { name: "Open again" }));
    act(() => d.host.emit({ status: "reconnecting", recording: game === "recording", players: [OLA], cast: [
      { id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 1 },
      { id: "b", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 },
    ] }));
    if (game === "recording") expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    else await waitFor(() => expect(button("Export").disabled).toBe(false));
    // The players don't hear that the host is back in the lobby.
    expect(d.host.inLobby).not.toContain(true);
    // Its takes stay.
    expect(d.takes.calls.filter((c) => c === "start")).toHaveLength(0);
    act(() => d.host.emit({ status: "open" }));
    expect(link(game === "recording" ? "Record" : "Result").getAttribute("aria-current")).toBe("page");
  });

  it("closes it for its players, or leaves it with Escape", async () => {
    const d = await start({ project: "a" });
    fireEvent.click(within(await ask()).getByRole("button", { name: "Close the lobby" }));
    expect(d.host.leftCalls).toEqual(["close"]);
    cleanup();
    const e = await start({ project: null });
    const open = await ask();
    act(() => { fireEvent.keyDown(open, { key: "Escape" }); });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(e.host.leftCalls).toEqual([]);
  });

  it("asks nothing without one", async () => {
    await start(null);
    await act(async () => {});
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("10. An unexported result", () => {
  async function result(recorded = true) {
    const d = desktop();
    if (recorded) d.takes.recorded = ["1"];
    render(<App platform={d.platform} />);
    await openPlay();
    fireEvent.click(card("Singleplayer").getByRole("button", { name: "Start singleplayer" }));
    await choose(() => screen.getByRole("combobox", { name: "Project" }), "a");
    const start = async () => { await waitFor(() => expect(button("Start recording").disabled).toBe(false)); fireEvent.click(button("Start recording")); };
    await start();
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.click(button(/^Finish early/));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    return { ...d, start };
  }
  const starts = (d: { takes: { calls: string[] } }) => d.takes.calls.filter((c) => c === "start").length;

  /** Play asks for the mode again (DUB-157). */
  const again = async () => {
    fireEvent.click(link("Play"));
    fireEvent.click((await screen.findAllByRole("button", { name: "Start singleplayer" }))[0]);
  };

  it("isn't wiped by the next Start recording without asking", async () => {
    const d = await result();
    await again();
    await d.start();
    const ask = await question("Start recording?");
    expect(starts(d)).toBe(1);
    // Jakub, 25 Dec: "it warns me but there is no obvious way to go back to that summary screen".
    expect(document.activeElement).toBe(within(ask).getByRole("button", { name: "Open result" }));
    fireEvent.click(document.activeElement!);
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    await again();
    await d.start();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Close" }));
    expect(starts(d)).toBe(1);
    // It is in the sidebar too, wherever the host went.
    fireEvent.click(link("Projects"));
    fireEvent.click(link("Result"));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    expect(link("Result").getAttribute("aria-current")).toBe("page");
    await again();
    await d.start();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Start recording" }));
    await waitFor(() => expect(starts(d)).toBe(2));
  });

  it("the way back to it goes with it", async () => {
    const d = await result();
    await again();
    await d.start();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Start recording" }));
    await waitFor(() => expect(starts(d)).toBe(2));
    // Finish leads to the new one's.
    await waitFor(() => expect(screen.queryByRole("link", { name: "Result" })).toBeNull());
  });

  it("is reached from a party hosted since", async () => {
    const d = await result();
    fireEvent.click(link("Play"));
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
    fireEvent.click(link("Result"));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
  });

  it("an exported one is replaced at once", async () => {
    const d = await result();
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.finish).toBeTruthy());
    await act(async () => d.exporter.finish!("D:\\Dubbing\\Space Pirates"));
    await again();
    await d.start();
    await waitFor(() => expect(starts(d)).toBe(2));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("124. stays when the next game can't start, which says why", async () => {
    const d = await result();
    d.takes.start = async () => { throw "Your disk needs 300 MB free"; };
    await again();
    await d.start();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Start recording" }));
    expect(await screen.findByText(/Your disk needs 300 MB free/)).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Your lines" })).toBeNull();
    fireEvent.click(button(/^Back/));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
  });
});

describe("124. The host's disk is full", () => {
  const host = { ...IDLE, status: "open" as const, code: "KXR-428" };
  const player = { status: "joined", error: null, ended: null, code: "KXR-428", name: "Ola", me: 1, hostAway: false, hostName: "Jakub", people: [] } as PlayerView;

  it("everyone is told once, and the player whose take is lost", () => {
    expect(hostNotes(host, { ...host, diskFull: true }).map((n) => n.title)).toEqual(["Your disk is full, so new takes aren't saved."]);
    expect(hostNotes({ ...host, diskFull: true }, { ...host, diskFull: true })).toEqual([]);
    expect(playerNotes(player, { ...player, hostDiskFull: true }).map((n) => n.title)).toEqual(["Jakub's disk is full, so new takes aren't saved."]);
    const full = { ...player, hostDiskFull: true, lost: ["1"], lostTexts: ["A dragon."] };
    expect(playerNotes(player, full).map((n) => n.title)).toEqual(["“A dragon.” isn't saved because Jakub's disk is full."]);
    expect(playerNotes(full, full)).toEqual([]);
    expect(playerNotes(full, { ...full, lost: ["1", "2"], lostTexts: ["A dragon.", "Run!"] }).map((n) => n.title)).toEqual(["“Run!” isn't saved because Jakub's disk is full."]);
  });

  it("a lost take isn't Kept any more in Record, and goes again when it's kept again", async () => {
    const sent: string[] = [];
    const takes = new PartyTakes(SCRIPT.lines, (line) => sent.push(line));
    await takes.save("party", "1", 5_000, { rate: 48_000, samples: new Float32Array(48_000).fill(0.5) });
    await takes.keep("party", "1");
    const projects = new FakeProjects();
    projects.scripts.party = SCRIPT;
    render(<RecordScreen party project={{ ...PIRATES, id: "party" }} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    const state = () => within(rows()[0]).getByRole("img").getAttribute("aria-label");
    expect(state()).toBe("Saved");
    act(() => { takes.setUnsent(["1"]); takes.setUnsent([]); takes.setLost(["1"]); });
    await waitFor(() => expect(state()).toBe("Recorded, saved when you go to the next line"));
    await takes.keep("party", "1");
    expect(sent).toEqual(["1", "1"]);
  });
});

describe("14. The microphone fails during a game", () => {
  it("another one is picked, or the same tried again, without leaving Record", async () => {
    const projects = new FakeProjects();
    projects.scripts.a = SCRIPT;
    const d = desktop();
    const mic = new FakeMic("missing");
    mic.devices = async () => mic.list;
    render(<RecordScreen project={PIRATES} projects={projects} takes={d.takes} mic={mic} onDone={() => {}} />);
    await screen.findByText("No microphone was found.");
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    fireEvent.click(button("Try again"));
    await waitFor(() => expect(mic.opened).toEqual([null, null]));
    mic.state = "allowed";
    await choose(() => screen.getByRole("combobox", { name: "Microphone" }), "built-in");
    await waitFor(() => expect(button(/^Record/).disabled).toBe(false));
    expect(mic.opened.at(-1)).toBe("built-in");
    expect(screen.queryByText("No microphone was found.")).toBeNull();
  });
});

describe("45 and 183. The numbers", () => {
  it("45. End recording counts the lines a friend who left didn't get to", async () => {
    const d = await game();
    act(() => d.host.emit({ players: [], cast: [
      { id: "v", part: { kind: "original" }, clips: clips(1), kept: 0, missing: 1 },
      { id: "b", part: { kind: "host" }, clips: clips(2), kept: 0, missing: 1 },
    ] }));
    fireEvent.click(button("End recording"));
    expect(screen.getByRole("alertdialog").textContent).toContain("2 lines have no take yet");
  });

  it("183. Result counts again when the last take arrives", async () => {
    const d = await game();
    act(() => d.host.emit({ played: PLAYED }));
    fireEvent.click(button("End recording"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "End recording" }));
    await screen.findByText(/2 lines have no take, so/);
    d.exporter.infoOf.originalLines = 1;
    act(() => d.host.emit({ played: [PLAYED[0], { ...PLAYED[1], kept: 1 }] }));
    await screen.findByText(/1 line has no take, so/);
  });
});

/** Jakub, 25 Dec: "yes local and singleplayers should survive too." */
describe("DUB-151. The app crashed during a game that isn't Online", () => {
  const left = { id: "g", project: "a", name: "Space Pirates", ended: false };
  const start = async (set: (d: ReturnType<typeof desktop>) => void) => {
    const d = desktop();
    set(d);
    render(<App platform={d.platform} />);
    return d;
  };
  const ask = () => question("Open your game again?");

  it("alone, goes on recording with the takes there were", async () => {
    const d = await start((d) => { d.takes.leftGame = left; });
    const goOn = d.takes.goOn.bind(d.takes);
    d.takes.goOn = async (id) => { d.takes.seed("a", "1", "kept", 5_000); return goOn(id); };
    fireEvent.click(within(await ask()).getByRole("button", { name: "Open again" }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(d.takes.leftCalls).toEqual(["open g"]);
    expect(d.takes.calls).not.toContain("start");
    expect(await screen.findByText("2 left")).toBeTruthy();
  });

  it("alone, goes back to Result", async () => {
    await start((d) => { d.takes.leftGame = { ...left, ended: true }; });
    fireEvent.click(within(await ask()).getByRole("button", { name: "Open again" }));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
  });

  it("deletes the takes only when told to", async () => {
    const d = await start((d) => { d.takes.leftGame = left; });
    const open = await ask();
    act(() => { fireEvent.keyDown(open, { key: "Escape" }); });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(d.takes.leftCalls).toEqual([]);
    cleanup();
    const e = await start((d) => { d.takes.leftGame = left; });
    fireEvent.click(within(await ask()).getByRole("button", { name: "Delete the takes" }));
    expect(e.takes.leftCalls).toEqual(["drop g"]);
  });

  it("asks before an update is offered, one dialog at a time", async () => {
    const d = desktop();
    d.takes.leftGame = left;
    render(<App platform={{ ...d.platform, updates: new FakeUpdates({ version: "0.1.9", current: "0.1.8" }) }} />);
    const open = await ask();
    await act(async () => {});
    expect(screen.queryByRole("alertdialog", { name: "Update available" })).toBeNull();
    act(() => { fireEvent.keyDown(open, { key: "Escape" }); });
    expect(await screen.findByRole("alertdialog", { name: "Update available" })).toBeTruthy();
  });

  it("keeps how far the game is", async () => {
    const d = await start(() => {});
    await openPlay();
    fireEvent.click(card("Singleplayer").getByRole("button", { name: "Start singleplayer" }));
    await choose(() => screen.getByRole("combobox", { name: "Project" }), "a");
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(d.takes.stages.at(-1)).toEqual([false, null]);
    fireEvent.click(button(/^Finish early/));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(d.takes.stages.at(-1)).toEqual([true, null]));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(button("Export"));
    await waitFor(() => expect(d.exporter.finish).toBeTruthy());
    await act(async () => d.exporter.finish!("D:\\Dubbing\\Space Pirates"));
    await waitFor(() => expect(d.takes.stages.at(-1)).toEqual([true, "D:\\Dubbing\\Space Pirates"]));
  });

  it("Local, opens the party again; when its server can't start it can be tried again", async () => {
    const d = await start((d) => { d.host.left = { project: "a", local: true }; });
    const again = async () => fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Open your party again?" })).getByRole("button", { name: "Open again" }));
    const reopen = d.host.reopen.bind(d.host);
    d.host.reopen = async () => { throw "Port 6767 is in use"; };
    await again();
    expect(await screen.findByText(/Port 6767 is in use/)).toBeTruthy();
    d.host.reopen = reopen;
    await again();
    act(() => d.host.emit({ status: "open", players: [OLA] }));
    // A local party shows its address, not a code (DUB-31).
    await waitFor(() => expect(screen.queryByText("KXR-428", { selector: "#code" })).toBeNull());
    expect(screen.getByText("Party", { selector: ".sbh" })).toBeTruthy();
  });
});
