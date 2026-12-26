// DUB-66: Jakub, 21 Dec 19:07: "When you download video in app there needs to be a notification. It should also unzip it
// in the user's library folder. Same with savign a project when host allows it - no notification at all (should be popup
// window that tells you that you saved it for both and that it's available in corresponding tabs)."
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResultScreen } from "../../client/ui/src/features/result/ResultScreen";
import { FakePlayer } from "./fakes/platform";
import { PLAYER_IDLE } from "../../client/ui/src/features/player";
import type { PlayerView } from "../../client/ui/src/ports";

const MB = 1024 * 1024;
const VIEW: PlayerView = {
  ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [], recording: true,
  result: { got: 3, of: 3 }, projectFile: { name: "Space Pirates.dubit", size: 2 * MB, getting: null, saved: true },
};

function result(o: { browser?: boolean; there?: boolean } = {}) {
  const player = Object.assign(new FakePlayer(), { inBrowser: !!o.browser, projectThere: !!o.there });
  player.view = VIEW;
  player.files = { video: "asset://result/dubbed.mp4", subtitles: "asset://result/dubbed.vtt", zip: { name: "Space Pirates 2026-12-17.zip", size: 812 * MB } };
  render(<ResultScreen view={VIEW} player={player} onLobby={() => {}} />);
  return player;
}
const zip = () => screen.findByRole("button", { name: "Download Space Pirates 2026-12-17.zip" });
const project = () => screen.getByRole("button", { name: "Download Space Pirates.dubit" });

describe("A player's downloads say which tab has them (DUB-66)", () => {
  it("the dubbed video: a dialog says it's in Library, and OK closes it", async () => {
    const p = result();
    fireEvent.click(await zip());
    const dialog = await screen.findByRole("dialog", { name: "Saved to Library" });
    expect(dialog.textContent).toContain("You'll find “Space Pirates” in Library.");
    expect(p.savedResult).toEqual(["zip"]);
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "OK" })));
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the project: a dialog says it's in Projects, and Escape closes it", async () => {
    result();
    await zip();
    fireEvent.click(project());
    const dialog = await screen.findByRole("dialog", { name: "Saved to Projects" });
    expect(dialog.textContent).toContain("You'll find “Space Pirates” in Projects.");
    // It listens for keys once it has the focus.
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "OK" })));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a project that's in Projects already is named, not added again", async () => {
    result({ there: true });
    await zip();
    fireEvent.click(project());
    const dialog = await screen.findByRole("dialog", { name: "Already in Projects" });
    expect(dialog.textContent).toContain("“Space Pirates” is already in Projects.");
  });

  it("a browser downloads them with no dialog: its own downloads list says so", async () => {
    result({ browser: true });
    fireEvent.click(await zip());
    // It may have been cancelled there, so the page doesn't say it was saved (DUB-120).
    await waitFor(() => expect((screen.getByRole("button", { name: /^Download .*\.zip$/ }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(/Saved to/)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

});
