// DUB-119: exporting doesn't lose takes, videos or the game (findings of 24 Dec).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import type { CastPart, LobbyView } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

const FOLDER = "D:\\Dubbing\\Space Pirates 2026-12-24";
const OLA = { peer: 1, name: "Ola", device: "browser", connected: true, inLobby: true } as LobbyView["players"][number];
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const link = (name: string) => screen.getByRole("link", { name });
const stage = () => screen.getByRole("main", { name: "Dubbed video" });

/** A party that is recording, with Ola playing Vela; `kept` of her one line. */
async function recording(kept = 0) {
  const d = hostingDesktop(JAKUB, "online");
  const exporter = new FakeExport();
  exporter.previewOf = "asset://dubbed.mp4";
  d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
  render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic(), exporter }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
  await choose(() => screen.getByLabelText("Project"), "a");
  const cast = [{ id: "v", part: { kind: "player", name: "Ola" } as CastPart, clips: { sent: 1, failed: 0, total: 1 }, kept }];
  let casts = 0;
  const start = async () => {
    // The fake host forgets the parts each time the lobby opens and sends the cast again, a moment after its rows show.
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(casts));
    casts = d.host.casts.length;
    act(() => d.host.emit({ cast }));
    await waitFor(() => expect(button("Start recording").disabled).toBe(false));
    fireEvent.click(button("Start recording"));
    await screen.findByRole("table", { name: "Progress" });
  };
  await start();
  return { ...d, exporter, start };
}

/** Ends the recording from Progress, on to Result. */
async function ended() {
  const d = await recording(1);
  fireEvent.click(button("End recording"));
  await waitFor(() => expect(button("Export").disabled).toBe(false));
  return d;
}

async function exportIt(exporter: FakeExport) {
  fireEvent.click(button("Export"));
  await waitFor(() => expect(exporter.finish).toBeTruthy());
  await act(async () => exporter.finish!(FOLDER));
  await screen.findByText(FOLDER);
}

describe("Result remembers the export", () => {
  it("after another screen: the video, where it is, and no warning (finding 57)", async () => {
    const d = await ended();
    await exportIt(d.exporter);
    fireEvent.click(link("Projects"));
    fireEvent.click(link("Result"));
    expect(await screen.findByText(FOLDER)).toBeTruthy();
    expect(stage().querySelector("video")).toBeTruthy();
    await waitFor(() => expect(button("Export").disabled).toBe(false));
    fireEvent.click(button("Export"));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Export again?" })).getByRole("button", { name: "Cancel" }));
    fireEvent.click(button("Back to lobby"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(link("Lobby").getAttribute("aria-current")).toBe("page");
  });

  it("until the next game", async () => {
    const d = await ended();
    await exportIt(d.exporter);
    fireEvent.click(button("Back to lobby"));
    await d.start();
    fireEvent.click(button("End recording"));
    expect(await screen.findByText("Press Export to make the dubbed video.")).toBeTruthy();
    expect(screen.queryByText(FOLDER)).toBeNull();
  });

  it("shows the running one, and won't start a second (finding 122)", async () => {
    const d = await ended();
    fireEvent.click(button("Export"));
    act(() => d.exporter.progress!(40));
    fireEvent.click(link("Projects"));
    act(() => d.exporter.progress!(60));
    fireEvent.click(link("Result"));
    expect((await within(stage()).findByRole("progressbar", { name: "Exporting" }) as HTMLProgressElement).value).toBe(60);
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
    expect(d.exporter.runs).toHaveLength(1);
    await act(async () => d.exporter.finish!(FOLDER));
    expect(await screen.findByText(FOLDER)).toBeTruthy();
  });

  // The next game waits for it since DUB-127.
  it("an export of the last game isn't the new game's", async () => {
    const d = await ended();
    await exportIt(d.exporter);
    fireEvent.click(button("Back to lobby"));
    await d.start();
    fireEvent.click(button("End recording"));
    expect(await screen.findByText("Press Export to make the dubbed video.")).toBeTruthy();
  });
});

describe("Exporting again (finding 4)", () => {
  it("one that fails leaves the last video on Result", async () => {
    const d = await ended();
    await exportIt(d.exporter);
    fireEvent.click(button("Export"));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Export again?" })).getByRole("button", { name: "Export again" }));
    await waitFor(() => expect(d.exporter.runs).toHaveLength(2));
    expect(stage().querySelector("video"), "it isn't open while its folder is replaced").toBeNull();
    await act(async () => d.exporter.fail!(new Error("The disk is full")));
    expect(screen.getByRole("alert").textContent).toContain("The disk is full");
    expect(stage().querySelector("video")).toBeTruthy();
    fireEvent.click(button("Back to lobby"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("says when the players couldn't be sent it", async () => {
    const d = await ended();
    d.exporter.sent = false;
    fireEvent.click(button("Export"));
    await act(async () => d.exporter.finish!(FOLDER));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't send it to the players");
  });
});
