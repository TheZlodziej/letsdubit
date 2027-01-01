// Jakub, 18 Dec 03:56: feedback after playing online (DUB-37).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { SessionScreen } from "../../client/ui/src/features/session/SessionScreen";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import { ExportScreen } from "./fakes/exportScreen";
import { CastTakes } from "../../client/ui/src/components/CastTakes";
import { webAppLink } from "../../client/ui/src/features/local-server/address";
import { joinCodeFrom, pageServer } from "../../client/ui/src/adapters/browser";
import type { Project, Script } from "../../client/ui/src/ports";
import { browser, FakeExport, FakeMic, FakeProjects, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { card, openPlay } from "./fakes/play";

const OPEN = { status: "open" as const, code: "KXR-428", joinLink: "https://dub.example.net/j/KXR-428", players: [] };

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("1. One link style: /j/…", () => {
  it("the local web app's link is /j/local", () => {
    expect(webAppLink({ port: 7777, here: "192.168.1.20" })).toBe("https://192.168.1.20:7777/j/local");
  });
  it("/j/local is the server that served the page, and no code", () => {
    expect(pageServer({ pathname: "/j/local", search: "", protocol: "https:", host: "192.168.1.20:7777" })).toBe("wss://192.168.1.20:7777");
    expect(joinCodeFrom("/j/local")).toBeUndefined();
    expect(pageServer({ pathname: "/j/KXR-428", search: "", protocol: "https:", host: "dub.example.net" })).toBeUndefined();
    // Old links still work.
    expect(pageServer({ pathname: "/", search: "?server=local", protocol: "https:", host: "192.168.1.20:7777" })).toBe("wss://192.168.1.20:7777");
  });
});

describe("2 and 3. Online settings while hosting", () => {
  async function lobby() {
    const d = hostingDesktop(JAKUB, "online");
    render(<App platform={d.platform} />);
    await openPlay();
    return d;
  }

  it("a new browser link base is saved before hosting starts, so the link uses it", async () => {
    const d = await lobby();
    let release = () => {};
    const save = d.profile.save.bind(d.profile);
    d.profile.save = (draft) => new Promise((ok) => { release = () => ok(save(draft)); });
    fireEvent.change(screen.getByLabelText("Browser link base"), { target: { value: "https://192.168.1.134" } });
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(d.host.starts).toBe(0);
    await act(async () => { release(); });
    await waitFor(() => expect(d.host.starts).toBe(1));
    expect(d.profile.current?.webUrl).toBe("https://192.168.1.134");
  });

  // DUB-36: they live on Play's Host card, which an open lobby replaces; Close lobby to change them.
  it("relay server and link base can't change while the lobby is open, even with nobody in it", async () => {
    const d = await lobby();
    fireEvent.click(card("Host a party").getByRole("button", { name: "Host party" }));
    act(() => d.host.emit(OPEN));
    await screen.findByText("KXR-428", { selector: "#code" });
    expect(screen.queryByLabelText("Server")).toBeNull();
    expect(screen.queryByLabelText("Browser link base")).toBeNull();
  });
});

describe("5. End recording before everyone finishes", () => {
  const SCRIPT = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 0, endMs: 1, text: "A" }, { id: "b", character: "v", startMs: 2, endMs: 3, text: "B" }] };
  const view = (kept: number) => ({ status: "open" as const, code: "K", joinLink: null, players: [], recording: true, cast: [{ id: "v", part: { kind: "player" as const, name: "Ola" }, clips: { sent: 2, failed: 0, total: 2 }, kept, missing: 2 - kept }] });

  it("asks first, saying how many lines have no take", () => {
    const end = vi.fn();
    render(<SessionScreen onCancel={() => {}} view={view(1)} script={SCRIPT} hostName="Jakub" onRecord={() => {}} onEnd={end} />);
    fireEvent.click(screen.getByRole("button", { name: "End recording" }));
    const ask = screen.getByRole("alertdialog", { name: "End recording?" });
    expect(ask.textContent).toContain("1 line has no take yet, so it keeps the original voice.");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(end).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "End recording" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End recording" }));
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("ends at once when every line is kept", () => {
    const end = vi.fn();
    render(<SessionScreen onCancel={() => {}} view={view(2)} script={SCRIPT} hostName="Jakub" onRecord={() => {}} onEnd={end} />);
    fireEvent.click(screen.getByRole("button", { name: "End recording" }));
    expect(end).toHaveBeenCalledTimes(1);
  });
});

// Jakub, 26 Dec: "End recording (before everything is recorded) should also be a red button" (DUB-195).
describe("End recording is red while lines are missing", () => {
  const SCRIPT = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#22C55E" }], lines: [{ id: "a", character: "v", startMs: 0, endMs: 1, text: "A" }, { id: "b", character: "b", startMs: 2, endMs: 3, text: "B" }] };
  const IN = { sent: 1, failed: 0, total: 1 };
  const screenOf = (host: number, ola: number) => (
    <SessionScreen onCancel={() => {}} script={SCRIPT} hostName="Jakub" onRecord={() => {}} onEnd={() => {}} view={{ status: "open", code: "K", joinLink: null, players: [], recording: true, cast: [
      { id: "v", part: { kind: "host" }, clips: IN, kept: host, missing: 1 - host },
      { id: "b", part: { kind: "player", name: "Ola" }, clips: IN, kept: ola, missing: 1 - ola },
    ] }} />
  );
  const end = () => screen.getByRole("button", { name: "End recording" });

  it("on Progress: the host's own or a player's, then it's the bright button", () => {
    const { rerender } = render(screenOf(0, 0));
    expect(end().className).toBe("btn danger");
    rerender(screenOf(0, 1));
    expect(end().className).toBe("btn danger");
    rerender(screenOf(1, 0));
    expect(end().className).toBe("btn danger");
    rerender(screenOf(1, 1));
    expect(end().className).toBe("btn pri");
  });

  // Jakub, 1 Jan: "x when not everyone is finished, arrow when everyone is" (DUB-210).
  it("has an X until everyone is done, then the arrow of Finish", () => {
    const icon = () => end().querySelector("[data-icon]")?.getAttribute("data-icon");
    const { rerender } = render(screenOf(0, 1));
    expect(icon()).toBe("close");
    rerender(screenOf(1, 0));
    expect(icon()).toBe("close");
    rerender(screenOf(1, 1));
    expect(icon()).toBe("finish");
  });

  it("in the question, until the last line comes in while it's open", () => {
    const { rerender } = render(screenOf(1, 0));
    fireEvent.click(end());
    const yes = () => within(screen.getByRole("alertdialog", { name: "End recording?" })).getByRole("button", { name: "End recording" });
    expect(yes().className).toBe("btn del");
    rerender(screenOf(1, 1));
    expect(yes().className).toBe("btn pri");
  });
});

describe("6 and 7. Record: Finish, and no Finish early for a player in a party", () => {
  const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
  const SCRIPT: Script = {
    characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
    lines: [
      { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course." },
      { id: "b", character: "v", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map." },
      { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it." },
    ],
  };
  async function open(seed: (t: FakeTakes) => void, party = false) {
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    const takes = new FakeTakes();
    takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    seed(takes);
    const done = vi.fn();
    const r = render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={done} party={party} />);
    await waitFor(() => expect(within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button")).toHaveLength(3));
    return { done, takes, r };
  }

  // A line left for later comes back first since DUB-123 (recording-microphone.test.tsx).
  it("Next line is Finish once no other line needs a take, and it keeps the take and goes back", async () => {
    const { done, takes } = await open((t) => { t.seed("p", "a", "recorded", 1_200); t.seed("p", "b", "kept", 10_000); t.seed("p", "c", "recorded", 20_000); });
    expect(screen.queryByRole("button", { name: /^Next line/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Finish\s*Enter$/ }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect((await takes.list("p")).find((t) => t.line === "a")?.state).toBe("kept");
  });

  // The host has it since DUB-134 (finish-early.test.tsx).
  it("a player's Record has no Finish early", async () => {
    await open((t) => t.seed("p", "a", "kept", 1_200), true);
    expect(screen.queryByRole("button", { name: /^Finish early/ })).toBeNull();
  });

  it("leaving a party's Record keeps takes recorded but not kept", async () => {
    const { takes, r } = await open((t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "b", "recorded", 10_000); }, true);
    r.unmount();
    await waitFor(async () => expect((await takes.list("p")).find((t) => t.line === "b")?.state).toBe("kept"));
  });
});

describe("8. Take stats: 0 takes, and none for the original voice", () => {
  it("someone who skipped everything shows 0 takes; Original voice shows nothing", () => {
    render(<CastTakes roles={[
      { name: "Vela", colour: "#A98BFF", playedBy: "Ola", takes: 0 },
      { name: "Bolt", colour: "#22C55E", playedBy: "Jakub", takes: 4 },
      { name: "Speaker 5", colour: "#9AA1AC", playedBy: null, takes: 0 },
    ]} />);
    const row = (n: string) => within(screen.getByRole("list", { name: "Cast" })).getByText(n).closest("li") as HTMLElement;
    expect(within(row("Vela")).getByText("0 takes")).toBeTruthy();
    expect(within(row("Speaker 5")).queryByText(/take/)).toBeNull();
  });
});

describe("9 and 10. Export settings", () => {
  // Jakub, 21 Dec 00:18: "this should not have scrollbars . The files thingy should be restricted so everything else
  // fits first without a scroll. then only the files have scrollbar".
  it("the Files list takes the room left and is the only part that scrolls, so ticking boxes doesn't move the panel", async () => {
    render(<ExportScreen project="a" exporter={new FakeExport()} />);
    const files = await screen.findByLabelText("Files");
    await waitFor(() => expect(files.textContent).toContain("letsdubit.json"));
    expect(files.style.minHeight).toBe("");
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    // The panel scrolls only when even the minimums below don't fit (a very short window): Files and Cast take the room.
    expect(css).toMatch(/\.export-side>\.part-files\{flex:1 1 0;min-height:136px\}/);
    expect(css).toMatch(/\.export-side>\*\{flex:none\}/);
    // Jakub, 21 Dec 00:56: "They should have minimum height also cast can also have scrollbar".
    expect(css).toMatch(/\.cast\{[^}]*max-height:150px;overflow-y:auto/);
    // Jakub, 24 Dec: "cannot see files when exporintg (cannot scroll there neither)": Cast gives way to Files, and in a
    // window too short for both the panel scrolls (DUB-120).
    expect(css).toMatch(/\.export-side>\.part-cast\{flex:0 1 auto;min-height:82px\}/);
    expect(css).toMatch(/\.cast\{[^}]*min-height:0/);
    expect(css).toMatch(/\.panes>\.export-side\{overflow-y:auto\}/);
    expect(css).toMatch(/\.part-files>pre\{flex:1;min-height:0;[^}]*overflow:auto/);
  });

  // Turned around by Jakub, 25 Dec, as Record's (DUB-136).
  it("one slider: 0 dB at the far right, down to -40, then Muted at the far left; no Mute box; 0 dB has no minus", async () => {
    const exporter = new FakeExport();
    render(<ExportScreen project="a" exporter={exporter} />);
    const slider = (await screen.findByLabelText("Original voices")) as HTMLInputElement;
    expect(screen.queryByRole("checkbox", { name: "Mute the original voices" })).toBeNull();
    fireEvent.change(slider, { target: { value: slider.max } });
    expect(screen.getByText("0 dB")).toBeTruthy();
    fireEvent.change(slider, { target: { value: "1" } });
    expect(screen.getByText("−40 dB")).toBeTruthy();
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.getByText("Muted")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exporter.runs[0]?.options).toMatchObject({ muteOriginal: true }));
  });
});

// Jakub, 18 Dec 04:22: "cannot join the lobby through the link from host (I think the local code is breaking it). Also,
// if code is local maybe you should not show that input".
describe("Joining from a local link", () => {
  it("the page's own server needs no Party server field; Join party uses it", async () => {
    const b = browser();
    render(<App platform={{ ...b.platform, localServer: "wss://192.168.1.20:7777" }} />);
    await screen.findByRole("button", { name: "Join party" });
    expect(screen.queryByLabelText("Party server")).toBeNull();
    expect(screen.queryByLabelText("Lobby code")).toBeNull();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ola" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Join party" }));
    expect(b.player.joins).toEqual([{ code: "", name: "Ola", server: "wss://192.168.1.20:7777" }]);
  });

  // The local server served a web app built before /j/local existed, which read "local" as a lobby code. Starting
  // the desktop app now builds the web app it serves first.
  it("the desktop app builds the web app it serves before it starts", () => {
    const scripts = JSON.parse(readFileSync(resolve(__dirname, "../../client/desktop/package.json"), "utf8")).scripts;
    expect(scripts["dev:frontend"]).toMatch(/^pnpm --filter @letsdubit\/web (run )?bundle && /);
    // Installers don't ship the web app, and their build machines (Desktop release, deploy/desktop-build) have no wasm tools.
    expect(scripts["build:frontend"]).toBe("vite build");
    const web = JSON.parse(readFileSync(resolve(__dirname, "../../client/web/package.json"), "utf8")).scripts;
    expect(web.bundle).toMatch(/pnpm run wasm && vite build/);
  });
});
