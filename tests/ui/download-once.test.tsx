// DUB-89: "when player presses download, allow downloading only once (unless host regenerates it or the download fails)"
// and "leave/close lobby button should be red and clear" (Jakub, 22 Dec).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { wasmPlayer, type MakeCore } from "../../client/ui/src/adapters/wasm";
import { ResultScreen } from "../../client/ui/src/features/result/ResultScreen";
import { PLAYER_IDLE, usePlayer } from "../../client/ui/src/features/player";
import { desktopPlayer, playDesktop } from "./fakes/platform";
import { hostParty, openPlay } from "./fakes/play";

const ZIP = "Space Pirates 2026-12-22.zip";
const PROJECT = { name: "Space Pirates.dubit", size: 2048, getting: null, saved: true };
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

async function onResult() {
  const d = desktopPlayer();
  render(<App platform={d.platform} />);
  await screen.findByRole("link", { name: "Play" });
  act(() => d.player.emit({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [], recording: true }));
  await screen.findByRole("link", { name: "Result" });
  d.player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", zip: { name: ZIP, size: 2048 } };
  act(() => d.player.emit({ recording: false, result: { got: 3, of: 3 }, projectFile: PROJECT }));
  fireEvent.click(screen.getByRole("link", { name: "Result" }));
  await screen.findByRole("button", { name: `Download ${ZIP}` });
  return d;
}
const ok = async () => fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "OK" }));

describe("A player downloads once", () => {
  it("the zip: off and Downloaded, also after going to the lobby and back; the project still downloads", async () => {
    const d = await onResult();
    fireEvent.click(button(`Download ${ZIP}`));
    await ok();
    expect(button(`Downloaded ${ZIP}`).disabled).toBe(true);
    expect(button(`Downloaded ${ZIP}`).textContent).toBe("Downloaded");
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    fireEvent.click(screen.getByRole("link", { name: "Result" }));
    expect(((await screen.findByRole("button", { name: `Downloaded ${ZIP}` })) as HTMLButtonElement).disabled).toBe(true);
    expect(d.player.savedResult).toEqual(["zip"]);
    fireEvent.click(button("Download Space Pirates.dubit"));
    await ok();
    expect(button("Downloaded Space Pirates.dubit").disabled).toBe(true);
  });

  it("a second click while it saves does nothing", async () => {
    const d = await onResult();
    let done!: () => void;
    const save = vi.spyOn(d.player, "saveResult").mockImplementation(() => new Promise((r) => { done = () => r({ path: ZIP, name: ZIP }); }));
    fireEvent.click(button(`Download ${ZIP}`));
    expect(button(`Download ${ZIP}`).disabled).toBe(true);
    fireEvent.click(button(`Download ${ZIP}`));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => done());
  });

  it.each([ZIP, PROJECT.name])("%s: a download that fails says why and can be tried again", async (name) => {
    const d = await onResult();
    d.player.saveFails = "Couldn't save: disk full";
    fireEvent.click(button(`Download ${name}`));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't save: disk full");
    d.player.saveFails = "";
    expect(button(`Download ${name}`).disabled).toBe(false);
    fireEvent.click(button(`Download ${name}`));
    await ok();
    expect(button(`Downloaded ${name}`).disabled).toBe(true);
  });

  it("a project that didn't arrive whole can be asked for again", async () => {
    const d = await onResult();
    act(() => d.player.emit({ projectFile: { ...PROJECT, saved: false } }));
    fireEvent.click(button("Download Space Pirates.dubit"));
    act(() => d.player.emit({ projectFile: { ...PROJECT, saved: false, getting: { got: 1, of: 2 } } }));
    act(() => d.player.emit({ projectFile: { ...PROJECT, saved: false } }));
    expect(button("Download Space Pirates.dubit").disabled).toBe(false);
    fireEvent.click(button("Download Space Pirates.dubit"));
    await waitFor(() => expect(d.player.projectWants).toBe(2));
  });

  it("the host exports again: the last video goes away, and the new one can be downloaded", async () => {
    const d = await onResult();
    fireEvent.click(button(`Download ${ZIP}`));
    await ok();
    act(() => d.player.emit({ result: null, downloaded: false }));
    expect(screen.getByText("Waiting for the host to export")).toBeTruthy();
    expect(screen.queryByText(ZIP)).toBeNull();
    act(() => d.player.emit({ recording: false, result: { got: 3, of: 3 } }));
    expect(((await screen.findByRole("button", { name: `Download ${ZIP}` })) as HTMLButtonElement).disabled).toBe(false);
  });

  // Changed by Jakub, 24 Dec: "allow redownloading the project if user canceled acceptance of downloading files". A
  // browser doesn't tell the page that, so there Download stays on (DUB-120).
  it("in a browser both can be downloaded again, straight away", async () => {
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => {};
    const files: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { files.push(this.download); });
    let file = new Uint8Array([1]);
    let wants = 0;
    // As the session was told before DUB-120: then Download went off.
    let told = false;
    const tell = () => { told = true; return "[]"; };
    const core = {
      join: () => "[]", setInLobby: () => "[]", clips: () => "[]", resultText: () => ZIP, resultZip: () => file, resultVideo: () => new Uint8Array(), projectFile: () => file, free: () => {},
      wantProject: () => { wants++; return "[]"; }, resultDownloaded: tell, projectDownloaded: tell,
      view: () => JSON.stringify({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, result: { got: 3, of: 3 }, downloaded: told, projectFile: { ...PROJECT, downloaded: told } }),
    };
    const player = wasmPlayer((() => core) as unknown as MakeCore, "ws://r");
    await player.join("KXR-428", "Ola");
    const Page = () => <ResultScreen view={usePlayer(player)} player={player} onLobby={() => {}} />;
    render(<Page />);
    for (const name of [ZIP, PROJECT.name]) {
      for (const _ of [1, 2]) {
        await waitFor(() => expect(button(`Download ${name}`).disabled).toBe(false));
        await act(async () => { fireEvent.click(button(`Download ${name}`)); });
      }
    }
    expect(files).toEqual([ZIP, ZIP, PROJECT.name, PROJECT.name]);
    expect(wants, "the host isn't asked again for what is here").toBe(0);
    expect(screen.queryByText(/Saved to/), "it may not have been").toBeNull();
    file = new Uint8Array();
    await expect(player.saveProject!()).rejects.toThrow("Nothing to save");
    await expect(player.saveResult!()).rejects.toThrow("Nothing to save");
  });
});

describe("The way out of the party is red", () => {
  const css = readFileSync("client/ui/src/components/app.css", "utf8");

  it.each(["online", "local"] as const)("Close lobby, %s", async (choice) => {
    const d = playDesktop({ choice });
    await d.server.start(6767);
    render(<App platform={d.platform} />);
    const panel = within(await hostParty(d.host));
    expect(panel.getByRole("button", { name: "Close lobby" }).className).toBe("btn sq del");
    expect(panel.getByRole("button", { name: /^Copy (code|address)$/ }).className).toBe("btn sq");
  });

  it("Leave party", async () => {
    const d = playDesktop();
    render(<App platform={d.platform} />);
    await openPlay();
    act(() => d.player.emit({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [] }));
    expect((await screen.findByRole("button", { name: "Leave party" })).className).toBe("btn sq del");
  });

  it("is filled with the error red, with a white icon", () => {
    expect(css).toMatch(/\.btn\.del\{background:var\(--err-fill\);border-color:var\(--err-fill\);color:#FFFFFF\}/);
  });
});
