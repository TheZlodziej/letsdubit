// DUB-55: players save the party's project, when the host allows it (Jakub, 20 Dec 14:34: "allow saving project when
// you join someone's party in the project export screen (after they play it). The host has to check whether users are
// allowed to download it or not.").
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { ExportScreen } from "../../client/ui/src/features/export/ExportScreen";
import { desktopPlayer, FakeExport, FakeHost, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

const MB = 1024 * 1024;
const box = () => screen.getByRole("checkbox", { name: /^Players can save the project/ }) as HTMLInputElement;

function hostExport(offered = false) {
  const host = new FakeHost();
  const view = render(<ExportScreen project="a" exporter={new FakeExport()} sharing projectOffered={offered} offerProject={(on) => host.offerProject(on)} />);
  return { host, view };
}

describe("The host lets players save the project (DUB-55)", () => {
  it("the box is off at first, under Players", async () => {
    hostExport();
    await screen.findByText("812 MB");
    const side = document.querySelector("aside.export-side") as HTMLElement;
    expect(within(side).getByText("Players")).toBeTruthy();
    expect(box().checked).toBe(false);
  });

  it("ticking it packs the project first, then the status bar says so", async () => {
    const { host, view } = hostExport();
    await screen.findByText("812 MB");
    fireEvent.click(box());
    expect(host.offers).toEqual([true]);
    expect(box().disabled).toBe(true);
    expect(screen.getByText("Packing…")).toBeTruthy();
    await act(async () => host.packed!());
    view.rerender(<ExportScreen project="a" exporter={new FakeExport()} sharing projectOffered offerProject={(on) => host.offerProject(on)} />);
    expect(box().checked).toBe(true);
    expect(box().disabled).toBe(false);
    expect(screen.getByRole("status").textContent).toContain("Players can save the project");
    fireEvent.click(box());
    await waitFor(() => expect(host.offers).toEqual([true, false]));
  });

  it("a project that can't be packed says why, and the box stays off", async () => {
    const host = new FakeHost();
    render(<ExportScreen project="a" exporter={new FakeExport()} sharing offerProject={() => Promise.reject(new Error("Can't pack the project: disk full"))} />);
    await screen.findByText("812 MB");
    fireEvent.click(box());
    expect((await screen.findByRole("alert")).textContent).toBe("Can't pack the project: disk full");
    expect(box().checked).toBe(false);
    expect(host.offers).toEqual([]);
  });

  it("Export outside a party has no Players section", async () => {
    render(<ExportScreen project="a" exporter={new FakeExport()} />);
    await screen.findByText("812 MB");
    expect(screen.queryByText("Players")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Players can save the project" })).toBeNull();
  });

  it("the party's Export has the box and follows the host's party", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
    render(<App platform={{ ...d.platform, exporter: new FakeExport() }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [], recording: true, cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 1 }] }));
    fireEvent.click(await screen.findByRole("link", { name: "Record" }));
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    const ask = screen.queryByRole("alertdialog", { name: "End recording?" });
    if (ask) fireEvent.click(within(ask).getByRole("button", { name: "End recording" }));
    await screen.findByText("Players can save the project");
    fireEvent.click(box());
    await act(async () => d.host.packed!());
    await waitFor(() => expect(box().checked).toBe(true));
    expect(d.host.offers).toEqual([true]);
  });
});

async function playerResult() {
  const d = desktopPlayer();
  render(<App platform={d.platform} />);
  await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [], recording: true }));
  await screen.findByRole("link", { name: "Result" });
  d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 812 * MB } };
  act(() => d.player.emit({ result: { got: 3, of: 3 } }));
  fireEvent.click(screen.getByRole("link", { name: "Result" }));
  await screen.findByText("Space Pirates 2026-12-17.zip");
  return d;
}
const projectFile = (o: Partial<{ getting: { got: number; of: number } | null; saved: boolean }> = {}) => ({ projectFile: { name: "Space Pirates.dubit", size: 1.2 * 1024 * MB, getting: null, saved: false, ...o } });

describe("Players save the project on Result (DUB-55)", () => {
  it("no row unless the host allows it", async () => {
    const d = await playerResult();
    expect(screen.queryByText("Space Pirates.dubit")).toBeNull();
    act(() => d.player.emit(projectFile()));
    expect(screen.getByText("Space Pirates.dubit")).toBeTruthy();
    expect(screen.getByText("Project file, 1.2 GB")).toBeTruthy();
    act(() => d.player.emit({ projectFile: null }));
    expect(screen.queryByText("Space Pirates.dubit")).toBeNull();
  });

  it("Download asks the host, counts what came, then saves it and says where", async () => {
    const d = await playerResult();
    act(() => d.player.emit(projectFile()));
    const download = () => screen.getByRole("button", { name: "Download Space Pirates.dubit" }) as HTMLButtonElement;
    expect(download().textContent).toBe("Download");
    fireEvent.click(download());
    await waitFor(() => expect(d.player.projectWants).toBe(1));
    act(() => d.player.emit(projectFile({ getting: { got: 2, of: 5 } })));
    expect(download().textContent).toBe("Getting 40%");
    expect(download().disabled).toBe(true);
    expect(d.player.savedProject).toEqual([]);
    act(() => d.player.emit(projectFile({ saved: true })));
    await waitFor(() => expect(d.player.savedProject).toEqual(["Space Pirates.dubit"]));
    expect((await screen.findByRole("status")).textContent).toContain("Saved to D:\\Projects\\p-1");
    // Changed by Jakub, 21 Dec 19:07: it goes into Projects, and a dialog says so (DUB-66).
    fireEvent.click(within(screen.getByRole("dialog", { name: "Saved to Projects" })).getByRole("button", { name: "OK" }));
    // Once it's in, Download saves another copy without asking again.
    fireEvent.click(download());
    await waitFor(() => expect(d.player.savedProject).toEqual(["Space Pirates.dubit", "Space Pirates.dubit"]));
    expect(d.player.projectWants).toBe(1);
  });

  it("the zip's Download still saves the zip", async () => {
    const d = await playerResult();
    act(() => d.player.emit(projectFile()));
    fireEvent.click(screen.getByRole("button", { name: "Download Space Pirates 2026-12-17.zip" }));
    await waitFor(() => expect(d.player.savedResult).toEqual(["zip"]));
    expect(d.player.projectWants).toBe(0);
  });
});
