// DUB-222, Library's changes of 2 January (U77 to U84). Jakub, 2 Jan: "others should stay where you exported them" (U79).
// The list, the move and the full disk are tested in Rust, beside the code.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { ExportScreen } from "./fakes/exportScreen";
import { VideosView } from "../../client/ui/src/features/home/LibraryViews";
import type { DubbedVideo } from "../../client/ui/src/ports";
import { FakeExport, FakeVideos, playDesktop } from "./fakes/platform";
import { startSolo } from "./fakes/play";
import { findRows, rows } from "./fakes/rows";
import { choose } from "./fakes/select";
import { openSettings } from "./fakes/settings";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const open = async (name: string) => { fireEvent.click(await screen.findByRole("link", { name })); };
const bar = () => document.querySelector(".footer-status")?.textContent ?? "";
const video = (project: string, more: Partial<DubbedVideo> = {}): DubbedVideo =>
  ({ folder: `C:\\V\\${project}`, video: `C:\\V\\${project}\\v.mp4`, project, voices: ["Vela, Ola"], lengthMs: 61_000, sizeBytes: 5e6, dubbedMs: 1, inLibrary: true, ...more });
function library(...some: DubbedVideo[]) {
  const videos = new FakeVideos();
  videos.rows = some;
  for (const v of some) if (!v.missing) videos.urls[v.folder] = `asset://${v.project}`;
  return videos;
}
function app(videos: FakeVideos) {
  const d = playDesktop({ choice: "online" });
  const exporter = new FakeExport();
  d.projects.rows = [{ id: "a", name: "Pilot", lengthMs: 600_000, editedMs: 5, state: "ready", percent: null }];
  d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "v", startMs: 2000, endMs: 3000, text: "Bye" }] };
  d.takes.lines = { a: [{ id: "1", startMs: 0, endMs: 1000 }, { id: "2", startMs: 2000, endMs: 3000 }] };
  d.takes.recorded = ["1"];
  render(<App platform={{ ...d.platform, exporter, videos }} />);
  return { ...d, exporter };
}
/** To Result, then an export into `folder` ends while Settings is open. */
async function exportAway(d: ReturnType<typeof app>, folder: string) {
  await startSolo();
  await choose(() => screen.getByLabelText("Project"), "a");
  await waitFor(() => expect(button("Start recording").disabled).toBe(false));
  fireEvent.click(button("Start recording"));
  await waitFor(() => expect(button(/^Finish early/).disabled).toBe(false));
  fireEvent.click(button(/^Finish early/));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
  await screen.findByText("1.2 GB");
  fireEvent.click(button("Export"));
  await open("Settings");
  await act(async () => { d.exporter.finish!(folder); });
}

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

it("U77. a missing Library folder is said, with a way to Settings, and the videos come back with it", async () => {
  const videos = library(video("Pilot"));
  videos.failList = "@no_library\u001ffolder\u001fD:\\Videos\\Let's dub it!";
  app(videos);
  await open("Library");
  expect((await screen.findByText("Failed to list your videos")).parentElement!.textContent)
    .toBe("Failed to list your videosThe Library folder D:\\Videos\\Let's dub it! is missing. Connect its disk, or pick another folder in Settings. Your videos come back with the folder.Settings");
  expect(screen.queryByText("No dubbed videos yet")).toBeNull();
  expect((screen.getByLabelText("Search library") as HTMLInputElement).disabled).toBe(true);
  // Its disk is connected again.
  videos.failList = null;
  fireEvent.focus(window);
  expect(await findRows()).toHaveLength(1);
  videos.failList = "@no_library\u001ffolder\u001fD:\\Videos";
  fireEvent.focus(window);
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  expect(await screen.findByRole("navigation", { name: "Settings sections" })).toBeTruthy();
});

it("U84. a list from a newer version is said", async () => {
  const videos = library();
  videos.failList = "@newer";
  render(<VideosView videos={videos} onSettings={() => {}} />);
  expect((await screen.findByText("Failed to list your videos")).nextSibling!.textContent)
    .toBe("The list was made by a newer version of Let's dub it! Update the app to see your videos.");
  // Settings wouldn't help.
  expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
});

it("U78. one whose folder moved stays in the list, and plays again once it's back", async () => {
  const videos = library(video("Pilot", { missing: true }), video("Muffin"));
  render(<VideosView videos={videos} />);
  const [pilot, muffin] = await findRows();
  expect(pilot.querySelector("[data-status=gone]")!.textContent).toBe("Moved or deleted");
  expect(pilot.textContent).toContain("1:01");
  expect(pilot.textContent).toContain("4.8 MB");
  expect(muffin.querySelector("[data-status]")).toBeNull();
  expect(button("Play Pilot").disabled).toBe(true);
  expect(button("Delete Pilot").disabled).toBe(false);
  videos.rows = [video("Pilot"), video("Muffin")];
  fireEvent.focus(window);
  await waitFor(() => expect(button("Play Pilot").disabled).toBe(false));
  expect(rows()[0].querySelector("[data-status]")).toBeNull();
});

describe("U79. Move videos", () => {
  const ask = async (...some: DubbedVideo[]) => {
    const videos = library(...some);
    videos.where = "D:\\Dubs";
    const d = app(videos);
    await openSettings("Storage");
    await screen.findByText("D:\\Dubs");
    d.picker.nextFolder = "E:\\New";
    fireEvent.click(button("Change Library folder"));
    return videos;
  };
  it("says which move and which stay", async () => {
    await ask(video("Pilot"), video("Muffin"), video("Far", { inLibrary: false }), video("Gone", { inLibrary: false, missing: true }));
    const said = (await screen.findByRole("alertdialog")).textContent;
    expect(said).toContain("2 dubbed videos are in D:\\Dubs. They will be moved.");
    expect(said).toContain("1 dubbed video is saved somewhere else, so it stays where it is.");
  });
  it("asks nothing when none of them is in the Library folder", async () => {
    const videos = await ask(video("Far", { inLibrary: false }));
    await waitFor(() => expect(videos.where).toBe("E:\\New"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

it("U80. an export that isn't in Library says so, with where it is", async () => {
  const exporter = new FakeExport();
  exporter.listed = false;
  render(<ExportScreen project="a" exporter={exporter} />);
  await screen.findByText("1.2 GB");
  fireEvent.click(button("Export"));
  await act(async () => { exporter.finish!("E:\\Dubs\\Pilot"); });
  await waitFor(() => expect(bar()).toBe("Failed to add it to Library.Saved to E:\\Dubs\\Pilot"));
  expect(document.querySelector(".message")!.getAttribute("data-kind")).toBe("warn");
  fireEvent.click(button("E:\\Dubs\\Pilot"));
  expect(exporter.shown).toEqual(["E:\\Dubs\\Pilot"]);
});

it("U81. Play in a notification says when the video is gone", async () => {
  const videos = library(video("Pilot", { missing: true }));
  const d = app(videos);
  await exportAway(d, "C:\\V\\Pilot");
  fireEvent.click(await screen.findByRole("button", { name: "Play" }));
  await findRows();
  const pop = (await screen.findByText("Failed to find “Pilot”.")).closest<HTMLElement>(".pop")!;
  expect(pop.textContent).toContain("It may have been moved or deleted.");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("U82. notifications come under the open video's title", () => {
  expect(css).toMatch(/\.app:has\(\.dialog\.watch\) \.pops\{top:calc\([^}]*\+ 60px\);right:calc\(\(100vw - var\(--watch\)\)\/2 \+ 8px\)\}/);
  expect(css).toMatch(/\.watch\{width:var\(--watch\)/);
});

it("U83. Delete says when it worked", async () => {
  render(<VideosView videos={library(video("Pilot"), video("Muffin"))} />);
  await findRows();
  fireEvent.click(button("Delete Pilot"));
  await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" })); });
  expect(bar()).toBe("“Pilot” successfully deleted.");
  expect(rows()).toHaveLength(1);
});
