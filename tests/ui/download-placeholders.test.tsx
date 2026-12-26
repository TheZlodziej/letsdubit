// DUB-120: "add placeholder for download button (and project button - like a not allowed one) instead of appearing randomly
// in results screen of people that joined party. Like waiting for host to export or something" (Jakub, 24 Dec).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { ResultScreen } from "../../client/ui/src/features/result/ResultScreen";
import { PLAYER_IDLE, usePlayer } from "../../client/ui/src/features/player";
import { FakePlayer } from "./fakes/platform";

const ZIP = "Space Pirates 2026-12-24.zip";
const PROJECT = { name: "Space Pirates.dubit", size: 2048, getting: null, saved: false };

function result(inBrowser: boolean) {
  const player = Object.assign(new FakePlayer(), { inBrowser });
  player.files = { video: "asset://dubbed.mp4", subtitles: "asset://dubbed.vtt", zip: { name: ZIP, size: 2048 } };
  const Page = () => <ResultScreen view={usePlayer(player)} player={player} onLobby={() => {}} />;
  render(<Page />);
  act(() => player.emit({ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [], result: null, projectFile: null }));
  return player;
}
/** Each row as it reads: what, its note, its button, and whether that is on. */
const rows = () => within(screen.getByRole("complementary", { name: "Download" })).getAllByRole("button")
  .map((b) => [...[...b.parentElement!.querySelectorAll(".col>span")].map((s) => s.textContent), b.textContent, !(b as HTMLButtonElement).disabled]);

describe.each([["app", false], ["browser", true]] as const)("A joined player's downloads (%s)", (_, inBrowser) => {
  it("are there from the start, off, and turn on in the same place", async () => {
    const player = result(inBrowser);
    const project = ["Project", "Not allowed by the host", "Download", false];
    expect(rows()).toEqual([["Dubbed video", "Waiting for the host", "Download", false], project]);
    act(() => player.emit({ result: { got: 1, of: 4 } }));
    expect(rows()).toEqual([["Dubbed video", "On its way", "Getting 25%", false], project]);
    act(() => player.emit({ result: { got: 4, of: 4 } }));
    await waitFor(() => expect(rows()).toEqual([[ZIP, "ZIP, 2 KB", "Download", true], project]));
    act(() => player.emit({ projectFile: PROJECT }));
    expect(rows()).toEqual([[ZIP, "ZIP, 2 KB", "Download", true], [PROJECT.name, "Project file, 2 KB", "Download", true]]);
  });

  it("the project can be allowed before the export, and taken back", () => {
    const player = result(inBrowser);
    act(() => player.emit({ projectFile: PROJECT }));
    expect(rows().map((r) => r[3])).toEqual([false, true]);
    act(() => player.emit({ projectFile: null }));
    expect(rows()[1]).toEqual(["Project", "Not allowed by the host", "Download", false]);
  });

  it("the host exports again: the video's row waits again", async () => {
    const player = result(inBrowser);
    act(() => player.emit({ result: { got: 4, of: 4 } }));
    await screen.findByText(ZIP);
    act(() => player.emit({ result: null }));
    expect(rows()[0]).toEqual(["Dubbed video", "Waiting for the host", "Download", false]);
  });

  it("once the party ended, the project doesn't blame the host", async () => {
    const player = result(inBrowser);
    act(() => player.emit({ result: { got: 4, of: 4 }, projectFile: PROJECT }));
    await screen.findByText(ZIP);
    act(() => player.emit({ status: "ended", ended: "lobby_closed", me: null }));
    expect(rows()).toEqual([[ZIP, "ZIP, 2 KB", "Download", true], ["Project", "The party ended", "Download", false]]);
  });
});

it("the pointer says not allowed over a button that is off", () => {
  expect(readFileSync("client/ui/src/components/app.css", "utf8")).toMatch(/\.result-dl\.off>\.btn:disabled\{pointer-events:auto;cursor:not-allowed/);
});

// Jakub, 26 Dec: "i dont like the fact that the button grows (because the percentage grows)" (DUB-175). "Getting 100%", the
// longest it says, is 143 wide.
it("the buttons don't grow as they count", () => {
  const css = readFileSync("client/ui/src/components/app.css", "utf8");
  expect(Number(/\.result-dl>\.btn\{min-width:(\d+)px;font-variant-numeric:tabular-nums\}/.exec(css)?.[1])).toBeGreaterThanOrEqual(143);
});
