// DUB-167: seven of the testers' findings that needed a new button or a bit of text (Jakub, 26 Dec: "rest is good").
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { hostNotes } from "../../client/ui/src/features/notifications/partyNotes";
import type { CastPart, LobbyView } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, FakeVideos, FakeWindow, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

const FOLDER = "D:\\Dubbing\\Space Pirates 2026-12-26";
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const dialog = (name: string) => screen.findByRole("alertdialog", { name });
const press = async (title: string, name: string) => fireEvent.click(within(await dialog(title)).getByRole("button", { name }));
const stage = () => screen.getByRole("main", { name: "Dubbed video" });
const status = () => document.querySelector(".footer-status")!.textContent;
const person = (peer: number, name: string) => ({ peer, name, device: "browser", connected: true, inLobby: true }) as LobbyView["players"][number];

function open() {
  const d = hostingDesktop(JAKUB, "online");
  const exporter = new FakeExport(), videos = new FakeVideos(), window = new FakeWindow();
  exporter.previewOf = "asset://dubbed.mp4";
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "t", name: "Tom", colour: "#A98BFF" }, { id: "j", name: "Jerry", colour: "#FF8BA9" }],
    lines: [{ id: "1", character: "t", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "j", startMs: 2000, endMs: 3000, text: "Ho" }] };
  render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic(), exporter, videos, window, version: async () => "0.1.167" }} />);
  return { ...d, exporter, videos, window };
}

const PLAYED: CastPart = { kind: "player", name: "Marek" };
const cast = (tom: CastPart, jerry: CastPart = { kind: "original" }) => ["t", "j"].map((id, i) => ({ id, part: [tom, jerry][i], clips: { sent: 1, failed: 0, total: 1 }, kept: 0 }));

async function lobby() {
  const d = open();
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [person(1, "Marek"), person(2, "Ola")] });
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
  act(() => d.host.emit({ cast: cast(PLAYED) }));
  return d;
}

async function recording() {
  const d = await lobby();
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await press("Start recording?", "Start recording");
  await screen.findByRole("table", { name: "Progress" });
  return d;
}

async function result() {
  const d = await recording();
  fireEvent.click(button("End recording"));
  await press("End recording?", "End recording");
  await waitFor(() => expect(button("Export").disabled).toBe(false));
  return d;
}

describe("Leave without saving? has Save (finding 94)", () => {
  const settings = async () => {
    const d = open();
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
    return d;
  };

  it("in Settings it saves, then leaves", async () => {
    const d = await settings();
    fireEvent.click(link("Library"));
    await press("Leave without saving?", "Save");
    await screen.findByRole("heading", { name: "Library" });
    expect(d.profile.current!.name).toBe("Kuba");
  });

  // Jakub, 26 Dec: "Leave without saving should say Discard changes" (DUB-172).
  it("the button that leaves without saving says Discard changes, also when closing the window", async () => {
    const d = await settings();
    const buttons = async () => within(await dialog("Leave without saving?")).getAllByRole("button").map((b) => b.textContent).filter(Boolean);
    act(() => d.window.held!());
    expect(await buttons()).toEqual(["Keep editing", "Discard changes", "Save"]);
    await press("Leave without saving?", "Keep editing");
    fireEvent.click(link("Library"));
    expect(await buttons()).toEqual(["Keep editing", "Discard changes", "Save"]);
    await press("Leave without saving?", "Discard changes");
    await screen.findByRole("heading", { name: "Library" });
    expect(d.profile.saved).toEqual([]);
  });

  it("after Back it saves, then goes back", async () => {
    await settings();
    fireEvent.click(button("Back"));
    await press("Leave without saving?", "Save");
    await screen.findByRole("heading", { name: "Projects" });
  });

  it("what can't be saved keeps you there, saying why", async () => {
    const d = await settings();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "" } });
    fireEvent.click(link("Library"));
    await press("Leave without saving?", "Save");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(d.profile.saved).toEqual([]);
  });

  it("closing the window saves first, too", async () => {
    const d = await settings();
    act(() => d.window.held!());
    await press("Leave without saving?", "Save");
    await waitFor(() => expect(d.window.calls).toEqual(["close"]));
    expect(d.profile.current!.name).toBe("Kuba");
  });

  const editor = async () => {
    const d = open();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Space Pirates" }));
    fireEvent.click(await within(await screen.findByRole("listbox", { name: "Lines" })).findByText("Hi"));
    fireEvent.change(await screen.findByLabelText("Text"), { target: { value: "Hello" } });
    return d;
  };

  it("in the line editor it saves the lines, then leaves", async () => {
    const d = await editor();
    fireEvent.click(link("Library"));
    await press("Leave without saving?", "Save");
    await screen.findByRole("heading", { name: "Library" });
    expect(d.projects.scripts.a.lines[0].text).toBe("Hello");
  });

  it("lines that can't be saved keep the editor open, with the reason", async () => {
    const d = await editor();
    d.projects.saveScript = async () => { throw "@disk_full"; };
    fireEvent.click(link("Library"));
    await press("Leave without saving?", "Save");
    expect((await screen.findByRole("alert")).textContent).toContain("your disk is full");
    expect(screen.getByLabelText("Text")).toBeTruthy();
  });

  const cut = async () => {
    const d = open();
    fireEvent.click(await screen.findByRole("button", { name: "Edit Space Pirates" }));
    await screen.findByText("Hi", { selector: ".ed-lines *" });
    const o = document.querySelector("[data-original]") as HTMLElement;
    o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
    fireEvent.contextMenu(o, { clientX: 5 * 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from the start to here" }));
    act(() => d.window.held!());
    await press("Leave without saving?", "Save");
    return d;
  };

  it("marked parts still ask, and the window closes only once the new video is made", async () => {
    const d = await cut();
    await press("Delete this part of the video?", "Delete and save");
    await waitFor(() => expect(d.projects.recuts).toHaveLength(1));
    expect(d.window.calls).toEqual([]);
    act(() => { d.projects.update("a", { state: "ready", percent: null }); });
    await waitFor(() => expect(d.window.calls).toEqual(["close"]));
  });

  it("Cancel on that question, or a cut that fails, keeps the window open", async () => {
    const d = await cut();
    await press("Delete this part of the video?", "Cancel");
    act(() => d.window.held!());
    await press("Leave without saving?", "Save");
    await press("Delete this part of the video?", "Delete and save");
    await waitFor(() => expect(d.projects.recuts).toHaveLength(1));
    act(() => { d.projects.update("a", { state: "ready", percent: null, error: "@disk_full" }); });
    expect((await screen.findByRole("alert")).textContent).toContain("your disk is full");
    expect(d.window.calls).toEqual([]);
  });
});

describe("Cancel the game on Progress (finding 30)", () => {
  it("is a plain button that asks what leaving asks, and Keep recording stays", async () => {
    const d = await recording();
    expect(button("Cancel the game").className).toBe("btn");
    fireEvent.click(button("Cancel the game"));
    expect((await dialog("Cancel the game?")).textContent).toContain("Marek and Ola go back to the lobby.");
    await press("Cancel the game?", "Keep recording");
    expect(d.host.cancels).toBe(0);
    fireEvent.click(button("Cancel the game"));
    await press("Cancel the game?", "Cancel the game");
    await screen.findByRole("button", { name: "Start recording" });
    expect([d.host.cancels, d.host.recordingEnds]).toEqual([1, 0]);
  });
});

describe("A player with a character leaves the lobby (finding 33)", () => {
  const LEFT = "Marek left, so Tom keeps the original voice.";
  const leaves = (d: Awaited<ReturnType<typeof lobby>>) => act(() => d.host.emit({ players: [person(2, "Ola")], cast: cast({ kind: "original" }) }));

  it("is said in yellow until someone else plays it", async () => {
    const d = await lobby();
    expect(status()).not.toContain("left");
    leaves(d);
    expect(screen.getByText(LEFT).closest(".message")!.getAttribute("data-kind")).toBe("warn");
    act(() => d.host.emit({ cast: cast({ kind: "player", name: "Ola" }) }));
    expect(status()).not.toContain("left");
  });

  it("goes once they are back", async () => {
    const d = await lobby();
    leaves(d);
    act(() => d.host.emit({ players: [person(2, "Ola"), person(3, "Marek")] }));
    expect(status()).not.toContain("Marek left");
  });

  it("is still there after a look at another page, where a yellow notification said it", async () => {
    const d = await lobby();
    fireEvent.click(link("Library"));
    leaves(d);
    expect(await screen.findByText("Marek left, so Tom keeps the original voice.")).toBeTruthy();
    fireEvent.click(link("Lobby"));
    expect(await screen.findByText(LEFT)).toBeTruthy();
  });

  it("isn't said of someone the host removed", async () => {
    const d = await lobby();
    fireEvent.click(button("Remove Marek"));
    await press("Remove Marek from the party?", "Remove player");
    leaves(d);
    expect(status()).not.toContain("Marek left");
    // Nor by the notification (DUB-193).
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    const listed = screen.getByRole("dialog", { name: "Notifications" }).textContent;
    expect(listed).toContain("Marek was removed from the party.");
    expect(listed).not.toContain("Marek left");
  });

  it("names every character, and only in the lobby", () => {
    const before = { status: "open", code: "K", joinLink: null, players: [person(1, "Marek")], cast: cast(PLAYED, PLAYED) } as LobbyView;
    const after = { ...before, players: [], cast: cast({ kind: "original" }) };
    const name = (id: string) => ({ t: "Tom", j: "Jerry" })[id]!;
    expect(hostNotes(before, after, false, false, name)[0]).toMatchObject({ kind: "warn", title: "Marek left, so Tom and Jerry keep the original voice." });
    expect(hostNotes(before, after, true, false, name)[0]).toMatchObject({ kind: "info", title: "Marek left." });
  });
});

describe("Result before the export (finding 56)", () => {
  it("says what to press", async () => {
    await result();
    expect(stage().textContent).toBe("Press Export to make the dubbed video.");
  });
});

describe("Stop for an export (finding 134)", () => {
  const stopped = (d: { exporter: FakeExport }) => act(async () => d.exporter.fail!("Stopped" as unknown as Error));

  it("stops it, with no error, and Export is there again", async () => {
    const d = await result();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    fireEvent.click(button("Export"));
    act(() => d.exporter.progress!(40));
    fireEvent.click(button("Stop"));
    expect(button("Stop").disabled).toBe(true);
    expect(stage().textContent).toContain("Stopping…");
    await stopped(d);
    expect(d.exporter.stops).toBe(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stage().textContent).toBe("Press Export to make the dubbed video.");
    expect(button("Export").disabled).toBe(false);
    expect(screen.queryByText("Couldn't export")).toBeNull();
    fireEvent.click(button("Export"));
    expect(button("Stop").disabled).toBe(false);
  });

  // Jakub, 26 Dec: "i dont like the fact that the button grows [...] I'd rather show the progress on the big screen and
  // replace the generate button with the stop generation one. Keep them the same size." (DUB-174)
  it("is in Export's place and never grows: how far it is shows in the big area", async () => {
    const d = await result();
    const it = button("Export"), all = it.parentElement!.querySelectorAll("button").length;
    fireEvent.click(it);
    expect(button("Stop"), "the same button").toBe(it);
    const says = it.innerHTML;
    for (const n of [4, 40, 99]) {
      act(() => d.exporter.progress!(n));
      expect(it.innerHTML).toBe(says);
      expect((within(stage()).getByRole("progressbar", { name: "Exporting" }) as HTMLProgressElement).value).toBe(n);
      expect(stage().textContent).toBe(`Exporting${n}%`);
    }
    expect(it.parentElement!.querySelectorAll("button")).toHaveLength(all);
    expect(it.querySelector(".same-size")!.children, "both words, so it's as wide as the wider one").toHaveLength(2);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.same-size\{display:grid\}/);
    expect(css).toMatch(/\.same-size>span\{grid-area:1\/1;/);
  });

  // Jakub, 26 Dec: "when you cancel the export (initial one) the button should still be primary color. It should only
  // switch after the firt export completes" (DUB-174), and "when it switches to stop button it should be daner/red button
  // (because it's not desired action)" (DUB-176).
  it("is red, and Export is the primary button until a first export is done, stopped and failed ones too", async () => {
    const d = await result();
    const it = button("Export");
    for (const end of ["Stopped", "No space left"]) {
      expect(it.className).toBe("btn pri");
      fireEvent.click(it);
      expect(it.className, "while it runs").toBe("btn danger");
      fireEvent.click(it);
      expect(it.className, "while it stops").toBe("btn danger");
      await act(async () => d.exporter.fail!(end as unknown as Error));
      expect(button("Export")).toBe(it);
      expect(it.className, end).toBe("btn pri");
    }
    fireEvent.click(it);
    await act(async () => d.exporter.finish!(FOLDER));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    expect(it.className, "exported").toBe("btn");
    fireEvent.click(it);
    await press("Export again?", "Export again");
    expect(it.className, "exporting again").toBe("btn danger");
    await stopped(d);
    expect(it.className, "Export again stopped").toBe("btn");
  });

  it("isn't pressed by the second click of a double-click on Export", async () => {
    const d = await result();
    fireEvent.click(button("Export"), { detail: 1 });
    fireEvent.click(button("Stop"), { detail: 2 });
    expect(d.exporter.stops).toBe(0);
  });

  it("is too late once the export is in its place", async () => {
    const d = await result();
    fireEvent.click(button("Export"));
    act(() => d.exporter.progress!(100));
    expect(button("Stop").disabled).toBe(true);
  });

  it("keeps the last export on Result, and names it so the players get it back", async () => {
    const d = await result();
    fireEvent.click(button("Export"));
    expect(d.exporter.runs[0].options.last).toBeUndefined();
    await act(async () => d.exporter.finish!(FOLDER));
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(button("Export"));
    await press("Export again?", "Export again");
    expect(d.exporter.runs[1].options.last).toBe(FOLDER);
    fireEvent.click(button("Stop"));
    await stopped(d);
    expect(stage().querySelector("video")).toBeTruthy();
    expect(screen.getByText(FOLDER)).toBeTruthy();
  });
});

describe("Subtitles for the host (finding 64)", () => {
  it("on Result, when they were exported", async () => {
    const d = await result();
    d.exporter.subtitlesOf = "blob:subs";
    fireEvent.click(button("Export"));
    await act(async () => d.exporter.finish!(FOLDER));
    expect((await screen.findByRole("button", { name: "Subtitles" })).getAttribute("aria-pressed")).toBe("true");
    expect(stage().querySelector("track")!.getAttribute("src")).toBe("blob:subs");
  });

  it("in Library, only for a video that has them", async () => {
    const d = open();
    const row = (folder: string, project: string) => ({ folder, video: `${folder}\\v.mp4`, project, voices: [], lengthMs: 1000, sizeBytes: 1, dubbedMs: 1, missing: false }) as never;
    d.videos.rows = [row("one", "One"), row("two", "Two")];
    d.videos.urls = { one: "asset://one", two: "asset://two" };
    d.videos.subs = { one: "blob:one" };
    fireEvent.click(await screen.findByRole("link", { name: "Library" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play One" }));
    fireEvent.click(await screen.findByRole("button", { name: "Subtitles" }));
    expect(button("Subtitles").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button("Close video"));
    fireEvent.click(button("Play Two"));
    await waitFor(() => expect(document.querySelector("video")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Subtitles" })).toBeNull();
  });
});

describe("Settings has About (finding 98)", () => {
  // Jakub, 26 Dec: "The information icon in settings does not match the rest - the rest is hollow design" (DUB-172).
  it("every section's icon is an outline: nothing bigger than a dot is filled", async () => {
    open();
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const icons = [...(await screen.findByRole("navigation", { name: "Settings sections" })).querySelectorAll("svg")];
    expect(icons.map((i) => i.getAttribute("data-icon"))).toContain("about");
    for (const i of icons) {
      expect([i.getAttribute("stroke-width"), i.getAttribute("width")]).toEqual(["1.75", "16"]);
      const filled = [...i.querySelectorAll("[fill]:not([fill=none])")];
      expect(filled.filter((f) => !(f.tagName === "circle" && Number(f.getAttribute("r")) < 1.5)), i.getAttribute("data-icon")!).toEqual([]);
    }
  });

  it("shows the version and the shortcuts, and search finds them", async () => {
    open();
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("button", { name: "About" }));
    const about = screen.getByRole("region", { name: "About" });
    expect(await within(about).findByText("0.1.167")).toBeTruthy();
    expect([...about.querySelectorAll(".set-name")].map((n) => n.textContent)).toEqual(["Version", "Line editor", "Record", "Video"]);
    expect(within(about).getByText("Undo").parentElement!.textContent).toBe("Ctrl+ZUndo");
    fireEvent.change(screen.getByLabelText("Search settings"), { target: { value: "shortcuts" } });
    expect(screen.getByRole("region", { name: "About" })).toBeTruthy();
  });
});
