// DUB-14: players get the dubbed video and watch it (canvas Result, P5).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { ExportScreen } from "./fakes/exportScreen";
import { browser, desktopPlayer, FakeExport } from "./fakes/platform";

const MB = 1024 * 1024;
const ROLES = [
  { name: "Vela", colour: "#A98BFF", lines: 31, playedBy: "Ola", kept: 31 },
  { name: "Bolt", colour: "#F57BBE", lines: 24, playedBy: "Jakub", kept: 24 },
  { name: "Speaker 5", colour: "#9AA1AC", lines: 3, playedBy: null, kept: 0 },
];

async function joined() {
  const d = desktopPlayer();
  render(<App platform={d.platform} />);
  await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Jakub", me: 1, hostName: "Marek", people: [], roles: ROLES, recording: true }));
  await screen.findByRole("link", { name: "Record" });
  return d;
}
const result = () => screen.getByRole("link", { name: "Result" });

describe("Watch the result (DUB-14)", () => {
  it("Result turns on when the dubbed video starts coming, and shows how far it is", async () => {
    const d = await joined();
    expect(screen.queryByRole("link", { name: "Result" })).toBeNull();
    act(() => d.player.emit({ recording: false, result: { got: 1, of: 3 } }));
    await waitFor(() => expect(result().getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(result());
    expect(await screen.findByText("Getting the dubbed video, 33%")).toBeTruthy();
  });

  it("plays the video with subtitles, lists the downloads and the cast", async () => {
    const d = await joined();
    d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 812 * MB } };
    act(() => d.player.emit({ recording: false, result: { got: 3, of: 3 } }));
    fireEvent.click(result());
    await waitFor(() => expect(document.querySelector("video")?.getAttribute("src")).toBe("asset://result/dubbed.mp4"));
    const track = document.querySelector("video track") as HTMLTrackElement;
    expect(track.getAttribute("src")).toBe("asset://result/dubbed.vtt");
    expect(track.hasAttribute("default")).toBe(true);
    // Jakub, 17 Dec 22:14: "The player should be able to download the same stuff as host just zipped."
    expect(screen.getByText("Space Pirates 2026-12-17.zip")).toBeTruthy();
    expect(screen.getByText("ZIP, 812 MB")).toBeTruthy();
    const cast = screen.getByRole("list", { name: "Cast" });
    expect(within(cast).getByText("Vela").parentElement?.textContent).toContain("Ola");
    expect(within(cast).getByText("Speaker 5").parentElement?.textContent).toContain("Original voice");
    expect(screen.getByText("Finished.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(screen.getByRole("link", { name: "Lobby" }).getAttribute("aria-current")).toBe("page");
  });

  it("Download saves a copy and says where, with Show folder", async () => {
    const d = await joined();
    d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 812 * MB } };
    act(() => d.player.emit({ recording: false, result: { got: 3, of: 3 } }));
    fireEvent.click(result());
    fireEvent.click(await screen.findByRole("button", { name: "Download Space Pirates 2026-12-17.zip" }));
    await waitFor(() => expect(d.player.savedResult).toEqual(["zip"]));
    expect((await screen.findByRole("status")).textContent).toContain("Saved to D:\\Videos\\Let's dub it!\\Space Pirates 2026-12-17");
    // Changed by Jakub, 21 Dec 19:07: a dialog says it's in Library (DUB-66).
    fireEvent.click(within(screen.getByRole("dialog", { name: "Saved to Library" })).getByRole("button", { name: "OK" }));
    // Changed by Jakub, 17 Dec 22:50: the path itself opens the folder; no Show in folder button.
    expect(screen.queryByRole("button", { name: "Show in folder" })).toBeNull();
    fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "D:\\Videos\\Let's dub it!\\Space Pirates 2026-12-17" }));
    expect(d.player.shownFiles).toEqual(["D:\\Videos\\Let's dub it!\\Space Pirates 2026-12-17"]);
  });
});

describe("The host's Export (DUB-14)", () => {
  it("says the dubbed video went to the players", async () => {
    const exporter = new FakeExport();
    render(<ExportScreen project="a" exporter={exporter} sharing arrived />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    expect(screen.getByRole("status").textContent).toContain("Successfully sent to the players.");
  });

  // Changed: the players get the whole export zipped, with or without the dubbed video (Jakub, 17 Dec 22:14).
  it("says so even when the dubbed video was left out", async () => {
    const exporter = new FakeExport();
    render(<ExportScreen project="a" exporter={exporter} sharing arrived />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Voice lines/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Dubbed video/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    expect(screen.getByRole("status").textContent).toContain("Successfully sent to the players.");
  });
});

describe("Players' next game and downloads (DUB-31)", () => {
  // Jakub, 17 Dec 21:26: "When the host started new game the player's screen should also go to new game (or make everyone join back lobby first before you can start next one) * Players do not see download button * Host (desktop) should also see video preview if this doesnt happen yet * Cannot start another game in the same lobby (the button is blocked, it still shows old lobby state)".
  it("a player goes to Result when the host ends recording, and to Record when the next game starts", async () => {
    const d = await joined();
    act(() => d.player.emit({ recording: false }));
    await waitFor(() => expect(result().getAttribute("aria-current")).toBe("page"));
    expect((await screen.findAllByText("Waiting for the host to export.")).length).toBeGreaterThan(0);
    act(() => d.player.emit({ recording: true, result: null }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Record" }).getAttribute("aria-current")).toBe("page"));
  });

  it("a browser player goes back to Record when the next game starts", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await screen.findByRole("button", { name: "Join party" });
    act(() => b.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: ROLES, recording: true }));
    act(() => b.player.emit({ recording: false }));
    await screen.findByRole("button", { name: "Back to lobby" });
    act(() => b.player.emit({ recording: true, result: null }));
    expect(await screen.findByRole("table", { name: "Progress" })).toBeTruthy();
  });

  it("an export without the dubbed video still has the zip to download", async () => {
    const d = await joined();
    d.player.files = { video: null, subtitles: "asset://result/dubbed.vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 3 * MB } };
    act(() => d.player.emit({ recording: false, result: { got: 1, of: 1 } }));
    expect(await screen.findByRole("button", { name: "Download Space Pirates 2026-12-17.zip" })).toBeTruthy();
    expect(document.querySelector("video")).toBeNull();
  });

  it("each download has a Download button you can see", async () => {
    const d = await joined();
    d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 812 * MB } };
    act(() => d.player.emit({ recording: false, result: { got: 3, of: 3 } }));
    await screen.findByText("Space Pirates 2026-12-17.zip");
    const buttons = screen.getAllByRole("button", { name: /^Download / });
    // The project's is there too, off until the host allows it (Jakub, 24 Dec, DUB-120).
    expect(buttons.map((b) => b.textContent)).toEqual(["Download", "Download"]);
    expect(buttons[0].classList.contains("btn")).toBe(true);
  });
});

// Jakub, 17 Dec 20:57: "the players do not see the final result after everyone is done playing and cannot export anything".
describe("Players get to the result by themselves (DUB-31)", () => {
  const FILES = { video: "blob:dubbed", subtitles: "blob:vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 8 * MB } };

  it("a desktop player's app opens Result once the dubbed video starts coming", async () => {
    const d = await joined();
    act(() => d.player.emit({ recording: false, result: { got: 1, of: 3 } }));
    await waitFor(() => expect(result().getAttribute("aria-current")).toBe("page"));
    expect(await screen.findByText("Getting the dubbed video, 33%")).toBeTruthy();
  });

  it("Result stays on for a player after the host ends recording", async () => {
    const d = await joined();
    act(() => d.player.emit({ recording: false, result: { got: 1, of: 3 } }));
    act(() => d.player.emit({ recording: false }));
    await waitFor(() => expect(result().getAttribute("aria-disabled")).toBeNull());
  });

  it("a browser player gets Result too: the video, the cast and downloads", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await screen.findByRole("button", { name: "Join party" });
    act(() => b.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: ROLES, recording: true }));
    b.player.files = FILES;
    act(() => b.player.emit({ recording: false, result: { got: 3, of: 3 } }));
    await waitFor(() => expect(document.querySelector("video")?.getAttribute("src")).toBe("blob:dubbed"));
    expect(within(screen.getByRole("list", { name: "Cast" })).getByText("Vela")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download Space Pirates 2026-12-17.zip" }));
    await waitFor(() => expect(b.player.savedResult).toEqual(["zip"]));
  });
});
