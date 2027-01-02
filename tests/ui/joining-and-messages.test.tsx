// DUB-216: what the bug hunt of 1 January found in joining a party, its messages and after a crash.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browserNames, codeFrom, joinCodeFrom } from "../../client/ui/src/adapters/browser";
import { isLocalLink } from "../../client/ui/src/features/join/code";
import { createNotes } from "../../client/ui/src/features/notifications/notes";
import { PopUps } from "../../client/ui/src/features/notifications/Notifications";
import { NameField } from "../../client/ui/src/features/play/NameField";
import type { LobbyView, PlayerView } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, browser, desktopJoiner, hostingDesktop, playDesktop, JAKUB } from "./fakes/platform";
import { card, hostParty, openPlay } from "./fakes/play";
import { choose, optionsOf } from "./fakes/select";

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

const person = (peer: number, name: string) => ({ peer, name, device: "desktop", connected: true, inLobby: true }) as LobbyView["players"][number];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const footer = () => document.querySelector(".footer-status")!.textContent;
const PARTY: Partial<PlayerView> = { status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], clips: [{ character: "Vela", count: 1 }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola" }] };

function desktop() {
  const d = hostingDesktop(JAKUB, "online");
  const takes = new FakeTakes(), exporter = new FakeExport();
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: 0, state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1_000, text: "Hi" }] };
  takes.lines.a = [{ id: "1", startMs: 0, endMs: 1_000 }];
  return { ...d, takes, exporter, platform: { ...d.platform, takes, exporter, mic: new FakeMic("allowed") } };
}

describe("A player's messages", () => {
  async function player(view: Partial<PlayerView> = {}) {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    await act(async () => b.player.emit({ ...PARTY, ...view }));
    return b;
  }

  it("the video of a game from before doesn't pull a page opened anew out of the lobby (B55)", async () => {
    const b = await player({ hostInLobby: true });
    await act(async () => b.player.emit({ result: { got: 0, of: 2 } }));
    await act(async () => b.player.emit({ result: { got: 2, of: 2 } }));
    expect(screen.queryByRole("complementary", { name: "Download" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Party" })).toBeTruthy();
  });

  it("while the host is on Result it opens, as before (B55)", async () => {
    const b = await player({ hostInLobby: false, recording: true });
    await act(async () => b.player.emit({ recording: false, result: { got: 0, of: 2 } }));
    expect(screen.getByRole("complementary", { name: "Download" })).toBeTruthy();
  });
});

describe("Notifications", () => {
  it("one under three others has its time too, and doesn't come back after them (B66)", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const notes = createNotes();
    render(<PopUps notes={notes} />);
    act(() => { for (const n of ["one", "two", "three", "four"]) notes.add({ kind: "ok", title: n, key: n } as never); });
    const shown = () => [...document.querySelectorAll(".pop .b")].map((e) => e.textContent);
    expect(shown()).toHaveLength(3);
    act(() => { vi.advanceTimersByTime(20_000); });
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(shown()).toEqual([]);
  });

  it("the button to a game's screen goes with the screen (B54)", () => {
    const notes = createNotes();
    const run = () => {};
    notes.add({ kind: "ok", title: "a", opens: "result", action: { label: "Watch", run } });
    notes.add({ kind: "ok", title: "b", opens: "record", action: { label: "Progress", run } });
    notes.gone("result");
    expect(Object.fromEntries(notes.list().map((n) => [n.title, !!n.action]))).toEqual({ a: false, b: true });
  });
});

describe("The host's lobby", () => {
  it("a deleted project leaves the party, also for its players (B56)", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [person(1, "Ola")] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.at(-1)?.length).toBe(1));
    d.projects.rows = [];
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    await waitFor(() => expect(d.host.casts.at(-1)).toEqual([]));
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    expect(optionsOf(await screen.findByLabelText("Project"))).not.toContain("Space Pirates");
    expect(button("Start recording").disabled).toBe(true);
  });

  it("three without a character are a list, not two ands (B59)", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [person(1, "Kai"), person(2, "Sam")] });
    await choose(() => screen.getByLabelText("Project"), "a");
    expect(await screen.findByText("You, Kai and Sam have no character.")).toBeTruthy();
  });
});

describe("After a crash", () => {
  it("a party's game that was exported is still exported, and its video can be watched (B57)", async () => {
    const d = desktop();
    d.host.left = { project: "a", local: false };
    const folder = "D:\\Dubbing\\Space Pirates";
    d.host.reopen = async () => ({ game: "ended", exported: folder });
    d.exporter.preview = async (at: string) => `video://${at}`;
    render(<App platform={d.platform} />);
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Open your party again?" })).getByRole("button", { name: "Open again" }));
    await act(async () => d.host.emit({ status: "open", code: "KXR-428", joinLink: null, players: [person(1, "Ola")] }));
    await waitFor(() => expect(document.querySelector("video")?.getAttribute("src")).toBe(`video://${folder}`));
  });

  it("how far a party's game is, is kept too (B57)", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [person(1, "Ola")] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ recording: true, cast: [{ id: "v", part: { kind: "player", name: "Ola" }, clips: { sent: 1, failed: 0, total: 1 }, kept: 1 }] }));
    await waitFor(() => expect(d.takes.stages.at(-1)).toEqual([false, null]));
  });
});

describe("Play", () => {
  it("can't host while it's joining a party: that would end up in both (B58)", async () => {
    const d = playDesktop({ choice: "online" });
    render(<App platform={d.platform} />);
    await openPlay();
    const host = () => card("Host a party").getByRole("button", { name: /^Host/ }) as HTMLButtonElement;
    await waitFor(() => expect(host().disabled).toBe(false));
    act(() => d.player.emit({ status: "connecting" }));
    expect(host().disabled).toBe(true);
    act(() => d.player.emit({ status: "idle" }));
    expect(host().disabled).toBe(false);
  });

  it("the app's own server that can't be reached has no address to check (B59)", async () => {
    const online = "wss://play.example.net/relay";
    const d = desktopJoiner({ online });
    render(<App platform={d.platform} />);
    await openPlay();
    const join = card("Join a party");
    fireEvent.change(join.getByLabelText("Lobby code"), { target: { value: "KXR-428" } });
    await waitFor(() => expect((join.getByRole("button", { name: "Join party" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(join.getByRole("button", { name: "Join party" }));
    act(() => d.player.emit({ status: "unreachable" }));
    await waitFor(() => expect(footer()).toContain("Check your connection"));
    expect(footer()).not.toContain("address");
  });
});

describe("The browser's Join a party", () => {
  it("an error goes once something else is filled in (B63)", async () => {
    const b = browser("KXR-428", "Ola");
    render(<App platform={b.platform} />);
    await waitFor(() => expect(button("Join party").disabled).toBe(false));
    fireEvent.click(button("Join party"));
    act(() => b.player.emit({ status: "refused", error: "removed" }));
    expect(footer()).not.toBe("");
    fireEvent.change(screen.getByLabelText("Lobby code"), { target: { value: "ABC-234" } });
    expect(footer()).toBe("");
  });

  it("links are read as a sentence leaves them (B61)", () => {
    for (const path of ["/j/KXR-428.", "/j/KXR-428)", "/J/kxr-428", "/j/KXR-428/"]) expect([path, joinCodeFrom(path)]).toEqual([path, "KXR-428"]);
    expect(codeFrom("?code=kxr428")).toBe("KXR-428");
    for (const path of ["/j/local", "/J/local/", "/j/local.", "https://x/j/local)"]) expect([path, isLocalLink(path)]).toEqual([path, true]);
    expect(joinCodeFrom("/j/local.")).toBeUndefined();
    expect(isLocalLink("/j/localhost")).toBe(false);
  });

  it("two tabs keep their own name; a new one starts with the last (B62)", () => {
    browserNames().save("Ola");
    // Another tab.
    localStorage.setItem("letsdubit.name", "Sam");
    expect(browserNames().load()).toBe("Ola");
    sessionStorage.clear();
    expect(browserNames().load()).toBe("Sam");
  });
});

it("a name left empty is the old one again, which everyone still sees (B65)", () => {
  const said: string[] = [];
  render(<NameField name="Ola" onRename={(n) => said.push(n)} onError={() => {}} />);
  const field = screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(field, { target: { value: " " } });
  fireEvent.blur(field);
  expect(field.value).toBe("Ola");
  expect(said).toEqual([]);
});
