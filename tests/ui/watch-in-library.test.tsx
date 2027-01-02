// DUB-80, Jakub, 22 Dec: "Allow video watching in library".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { DubbedVideo } from "../../client/ui/src/ports";
import { desktop, FakeVideos } from "./fakes/platform";
import { findRows, rows as shownRows } from "./fakes/rows";

afterEach(cleanup);
const PILOT: DubbedVideo = { folder: "C:\\V\\Pilot", video: "C:\\V\\Pilot\\Pilot (dubbed).mp4", project: "Pilot", voices: [], lengthMs: 1000, dubbedMs: 2 };
const VOICES_ONLY: DubbedVideo = { folder: "C:\\V\\Muffin", video: null, project: "Muffin", voices: [], lengthMs: 1000, dubbedMs: 1 };

async function open(rows = [PILOT, VOICES_ONLY]) {
  const videos = new FakeVideos();
  videos.rows = rows;
  videos.urls = { [PILOT.folder]: "asset://pilot.mp4" };
  render(<App platform={{ ...desktop().platform, videos }} />);
  fireEvent.click(await screen.findByRole("link", { name: "Library" }));
  const [pilot, muffin] = await findRows();
  return { videos, pilot, muffin };
}
const play = async (row: HTMLElement) => act(async () => { fireEvent.click(within(row).getByRole("button", { name: "Play Pilot" })); });
const dialog = () => screen.queryByRole("dialog", { name: "Pilot" });
const player = () => within(dialog()!).getByLabelText("Dubbed video") as HTMLVideoElement;

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

describe("Watch videos in Library (DUB-80)", () => {
  it("Play opens the video over Library, with the app's own bar, and starts it", async () => {
    const { pilot } = await open();
    await play(pilot);
    expect(player().getAttribute("src")).toBe("asset://pilot.mp4");
    expect(player().controls).toBe(false);
    expect(within(dialog()!).getByRole("slider", { name: "Seek" })).toBeTruthy();
    expect(player().autoplay).toBe(true);
    expect(document.activeElement).toBe(player());
  });

  it("Play in the menu opens it too", async () => {
    const { pilot } = await open();
    fireEvent.contextMenu(pilot);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Play" })); });
    expect(player()).toBeTruthy();
  });

  // Jakub, 22 Dec 19:43: "in library, double click should open a preview not just click" (DUB-82).
  it("a double-click anywhere on the row opens it, but not a click, nor a double-click on its buttons", async () => {
    const { pilot } = await open();
    expect(pilot.hasAttribute("data-open")).toBe(true);
    for (const name of ["More for Pilot", "Delete Pilot"]) {
      await act(async () => { fireEvent.click(within(pilot).getByRole("button", { name })); });
      expect(dialog()).toBeNull();
      await act(async () => { fireEvent.doubleClick(within(pilot).getByRole("button", { name })); });
      expect(dialog()).toBeNull();
      fireEvent.keyDown(window, { key: "Escape" });
    }
    await act(async () => { fireEvent.click(within(pilot).getByText("Pilot")); });
    expect(dialog()).toBeNull();
    await act(async () => { fireEvent.doubleClick(within(pilot).getByText("Pilot")); });
    expect(player()).toBeTruthy();
  });

  // Play opens it on the first click, so a double-click's second one lands on the player, which would pause it.
  it("a double-click on Play still plays it; later clicks on the player work", async () => {
    const { pilot } = await open();
    await play(pilot);
    expect(fireEvent.click(player(), { detail: 2 })).toBe(false);
    expect(fireEvent.click(player(), { detail: 1 })).toBe(true);
    expect(fireEvent.click(player(), { detail: 2 })).toBe(true);
  });

  it("Close video and Escape close it; Escape in full screen only leaves full screen", async () => {
    const { pilot } = await open();
    await play(pilot);
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Close video" }));
    expect(dialog()).toBeNull();
    await play(pilot);
    let left = 0;
    Object.defineProperty(document, "fullscreenElement", { value: player(), configurable: true });
    Object.defineProperty(document, "exitFullscreen", { value: async () => { left += 1; }, configurable: true });
    try {
      fireEvent.keyDown(window, { key: "Escape" });
      expect(dialog()).toBeTruthy();
      expect(left).toBe(1);
    } finally {
      delete (document as { fullscreenElement?: unknown }).fullscreenElement;
      delete (document as { exitFullscreen?: unknown }).exitFullscreen;
    }
    fireEvent.keyDown(window, { key: "Escape" });
    expect(dialog()).toBeNull();
  });

  it("an export without the video doesn't play", async () => {
    const { muffin } = await open();
    expect((within(muffin).getByRole("button", { name: /^Play/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(muffin.hasAttribute("data-open")).toBe(false);
    await act(async () => { fireEvent.doubleClick(muffin); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  // Jakub, 22 Dec 06:27: "You should be able to go to the next video from the list too".
  it("Next video and Previous video go through the list as it's shown, past exports without a video", async () => {
    const { videos } = await open([PILOT, VOICES_ONLY, { ...PILOT, folder: "C:\\V\\Two", project: "Pilot two" }, { ...PILOT, folder: "C:\\V\\Other", project: "Other" }]);
    videos.urls = { ...videos.urls, "C:\\V\\Two": "asset://two.mp4", "C:\\V\\Other": "asset://other.mp4" };
    await play(shownRows()[0]);
    const go = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name }) as HTMLButtonElement;
    const on = () => [screen.getByRole("dialog").querySelector("h2")!.textContent, screen.getByLabelText("Dubbed video").getAttribute("src")];
    expect(go("Previous video").disabled).toBe(true);
    await act(async () => { fireEvent.click(go("Next video")); });
    expect(on()).toEqual(["Pilot two", "asset://two.mp4"]);
    expect(document.activeElement).toBe(screen.getByLabelText("Dubbed video"));
    await act(async () => { fireEvent.click(go("Next video")); });
    expect(on()).toEqual(["Other", "asset://other.mp4"]);
    expect(go("Next video").disabled).toBe(true);
    await act(async () => { fireEvent.click(go("Previous video")); });
    expect(on()).toEqual(["Pilot two", "asset://two.mp4"]);
    fireEvent.keyDown(window, { key: "Escape" });
    // Other is searched away, so Pilot two is the last.
    fireEvent.change(screen.getByRole("searchbox", { name: "Search library" }), { target: { value: "pilot" } });
    await act(async () => { fireEvent.doubleClick(shownRows()[1]); });
    expect(on()[0]).toBe("Pilot two");
    expect(go("Next video").disabled).toBe(true);
  });

  it("says when it can't be played", async () => {
    const { pilot } = await open();
    await play(pilot);
    fireEvent.error(player());
    expect(within(dialog()!).getByRole("alert").textContent).toBe("This video can't be played.");
  });

  it("the whole player fits the window, whatever the video's shape", () => {
    expect(css).toMatch(/--watch:min\([^}]*100vw[^}]*\(100vh - 212px\)/);
    expect(css).toMatch(/\.watch\{width:var\(--watch\)/);
    expect(css).toMatch(/\.watch \.player[^{]*>\.stage\{[^}]*aspect-ratio:16\/9/);
  });
});

// Jakub, 26 Dec 10:52: "The list preview should have a different icon like no-video icon [...] like black screen + icon",
// and 10:54: "it can also drop info notification when you are trying to double click it to open (but when ur watching and
// play next it should be skipped automatically)".
describe("A video whose file is gone (DUB-162)", () => {
  const video = (project: string, more: Partial<DubbedVideo> = {}): DubbedVideo => ({ ...PILOT, folder: `C:\\V\\${project}`, project, pictureUrl: `asset://${project}.jpg`, ...more });
  const doubleClick = (row: HTMLElement) => act(async () => { fireEvent.doubleClick(row); });
  const picture = (row: HTMLElement) => row.querySelector(".thumb")!;

  it("has a black picture with a no-video icon and Play off, as does one exported without a video", async () => {
    await open([PILOT, video("Gone", { missing: true }), VOICES_ONLY]);
    for (const row of shownRows().slice(1)) {
      expect(picture(row).querySelector("[data-icon=no-video]")).toBeTruthy();
      // Jakub, 26 Dec: "disable the watch button instead of hiding it" (DUB-163).
      expect((within(row).getByRole("button", { name: /^Play/ }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.contextMenu(row);
      expect((screen.getByRole("menuitem", { name: "Play" }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    }
    expect((within(shownRows()[0]).getByRole("button", { name: /^Play/ }) as HTMLButtonElement).disabled).toBe(false);
    expect(picture(shownRows()[0]).querySelector("[data-icon=no-video]")).toBeNull();
    expect(css).toMatch(/\.no-video\{[^}]*background:#000000/);
  });

  it("a double-click says so in a notification and opens nothing", async () => {
    await open([video("Gone", { missing: true }), VOICES_ONLY]);
    await doubleClick(shownRows()[0]);
    expect(screen.getByText("Failed to find “Gone”.").nextSibling!.textContent).toBe("It may have been moved or deleted.");
    await doubleClick(shownRows()[1]);
    expect(screen.getByText("“Muffin” has no video because it was exported without one.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("deleted while the list is open: Play says so, and its row changes", async () => {
    const { videos, pilot } = await open();
    videos.urls = {};
    await play(pilot);
    expect(screen.getByText("Failed to find “Pilot”.").nextSibling!.textContent).toBe("It may have been moved or deleted.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(picture(shownRows()[0]).querySelector("[data-icon=no-video]")).toBeTruthy();
  });

  it("Next and Previous skip it without a word, also one that went meanwhile", async () => {
    const { videos } = await open([PILOT, video("Gone", { missing: true }), video("Just now"), video("Last")]);
    videos.urls = { ...videos.urls, "C:\\V\\Last": "asset://last.mp4" };
    await play(shownRows()[0]);
    const go = (name: string) => act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name })); });
    await go("Next video");
    expect(screen.getByRole("dialog").querySelector("h2")!.textContent).toBe("Last");
    await go("Previous video");
    expect(screen.getByRole("dialog").querySelector("h2")!.textContent).toBe("Pilot");
    expect(screen.queryByText("Failed to find “Pilot”.")).toBeNull();
  });

  it("Reveal in File Explorer shows the export's folder, also without a video", async () => {
    const { videos } = await open([PILOT, video("Gone", { missing: true })]);
    for (const row of shownRows()) {
      fireEvent.contextMenu(row);
      await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Reveal in File Explorer" })); });
    }
    expect(videos.shown).toEqual([PILOT.folder, "C:\\V\\Gone"]);
  });

  it("the list is read again when you come back to the app", async () => {
    const { videos } = await open();
    videos.rows = [{ ...PILOT, missing: true }];
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(picture(shownRows()[0]).querySelector("[data-icon=no-video]")).toBeTruthy();
  });
});
