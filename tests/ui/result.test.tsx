// DUB-14: players get the dubbed video and watch it (canvas Result, P5).
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { ExportScreen } from "../../client/ui/src/features/export/ExportScreen";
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
  await screen.findByRole("link", { name: "Join a party" });
  act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Jakub", me: 1, hostName: "Marek", people: [], roles: ROLES, recording: true }));
  await screen.findByRole("link", { name: "Result" });
  return d;
}
const result = () => screen.getByRole("link", { name: "Result" });

describe("Watch the result (DUB-14)", () => {
  it("Result turns on when the dubbed video starts coming, and shows how far it is", async () => {
    const d = await joined();
    expect(result().getAttribute("aria-disabled")).toBe("true");
    act(() => d.player.emit({ result: { got: 1, of: 3 } }));
    await waitFor(() => expect(result().getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(result());
    expect(await screen.findByText("Getting the dubbed video 33%")).toBeTruthy();
  });

  it("plays the video with subtitles, lists the downloads and the cast", async () => {
    const d = await joined();
    d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", sizes: { video: 812 * MB, subtitles: 14 * 1024 } };
    act(() => d.player.emit({ result: { got: 3, of: 3 } }));
    fireEvent.click(result());
    await waitFor(() => expect(document.querySelector("video")?.getAttribute("src")).toBe("asset://result/dubbed.mp4"));
    const track = document.querySelector("video track") as HTMLTrackElement;
    expect(track.getAttribute("src")).toBe("asset://result/dubbed.vtt");
    expect(track.hasAttribute("default")).toBe(true);
    expect(screen.getByText("MP4, 812 MB")).toBeTruthy();
    expect(screen.getByText("SRT, 14 KB")).toBeTruthy();
    const cast = screen.getByRole("list", { name: "Cast" });
    expect(within(cast).getByText("Vela").parentElement?.textContent).toContain("Ola");
    expect(within(cast).getByText("Speaker 5").parentElement?.textContent).toContain("Original voice");
    expect(screen.getByText("Finished")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(screen.getByRole("link", { name: "Lobby" }).getAttribute("aria-current")).toBe("page");
  });

  it("Download saves a copy and says where, with Show folder", async () => {
    const d = await joined();
    d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", sizes: { video: 812 * MB, subtitles: 14 * 1024 } };
    act(() => d.player.emit({ result: { got: 3, of: 3 } }));
    fireEvent.click(result());
    const video = await screen.findByRole("button", { name: /Download Dubbed video/ });
    fireEvent.click(video);
    await waitFor(() => expect(d.player.savedResult).toEqual(["video"]));
    expect((await screen.findByRole("status")).textContent).toContain("Saved to D:\\Videos\\Let's dub it!\\Space Pirates (dubbed).mp4");
    fireEvent.click(screen.getByRole("button", { name: "Show in folder" }));
    expect(d.player.shownFiles).toEqual(["D:\\Videos\\Let's dub it!\\Space Pirates (dubbed).mp4"]);
  });
});

describe("The host's Export (DUB-14)", () => {
  it("says the dubbed video went to the players", async () => {
    const exporter = new FakeExport();
    render(<ExportScreen project="a" exporter={exporter} sharing />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    expect(screen.getByRole("status").textContent).toContain("Sent to the players");
  });

  it("doesn't say so when the dubbed video was left out", async () => {
    const exporter = new FakeExport();
    render(<ExportScreen project="a" exporter={exporter} sharing />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Dubbed video/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    expect(screen.getByRole("status").textContent).not.toContain("Sent to the players");
  });
});

// Jakub, 17 Dec 20:57: "the players do not see the final result after everyone is done playing and cannot export anything".
describe("Players get to the result by themselves (DUB-31)", () => {
  const FILES = { video: "blob:dubbed", subtitles: "blob:vtt", sizes: { video: 8 * MB, subtitles: 1024 } };

  it("a desktop player's app opens Result once the dubbed video starts coming", async () => {
    const d = await joined();
    act(() => d.player.emit({ result: { got: 1, of: 3 } }));
    await waitFor(() => expect(result().getAttribute("aria-current")).toBe("page"));
    expect(await screen.findByText("Getting the dubbed video 33%")).toBeTruthy();
  });

  it("Result stays on for a player after the host ends recording", async () => {
    const d = await joined();
    act(() => d.player.emit({ result: { got: 1, of: 3 } }));
    act(() => d.player.emit({ recording: false }));
    await waitFor(() => expect(result().getAttribute("aria-disabled")).toBeNull());
  });

  it("a browser player gets Result too: the video, the cast and downloads", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    await screen.findByRole("button", { name: "Join party" });
    act(() => b.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: ROLES, recording: true }));
    b.player.files = FILES;
    act(() => b.player.emit({ result: { got: 3, of: 3 } }));
    await waitFor(() => expect(document.querySelector("video")?.getAttribute("src")).toBe("blob:dubbed"));
    expect(screen.getByRole("link", { name: "Result" }).getAttribute("aria-current")).toBe("page");
    expect(within(screen.getByRole("list", { name: "Cast" })).getByText("Vela")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Download Dubbed video/ }));
    await waitFor(() => expect(b.player.savedResult).toEqual(["video"]));
  });
});
