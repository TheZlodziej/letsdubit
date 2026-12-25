// DUB-131. Jakub, 25 Dec 14:31: "I cahnged my nickname in lobby but it did not show in progress screen".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { CastPart, LobbyView, Role } from "../../client/ui/src/ports";
import { browser, desktopPlayer, FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty } from "./fakes/play";

afterEach(cleanup);

const OLA = { peer: 1, name: "Ola", device: "browser", connected: true, inLobby: true } as LobbyView["players"][number];
// The table is there before the lines are: the row comes with them.
const who = async (character: string) => (await within(await screen.findByRole("table", { name: "Progress" })).findByRole("row", { name: character })).querySelectorAll("[role=cell]")[2].textContent;

describe("The host's Progress has the names of the lobby", () => {
  it("the host's new name, and a player's", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = {
      characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }, { id: "b", name: "Bolt", colour: "#22C55E" }],
      lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }, { id: "2", character: "b", startMs: 2000, endMs: 3000, text: "Yo" }],
    };
    const cast = (player: string) => [{ id: "v", part: { kind: "host" } as CastPart }, { id: "b", part: { kind: "player", name: player } as CastPart }];
    render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic(), exporter: new FakeExport() }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, name: "Jakub", players: [OLA] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ cast: cast("Ola") }));
    act(() => d.host.emit({ name: "Kuba", players: [{ ...OLA, name: "Ola K" }], cast: cast("Ola K") }));
    const start = () => screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(start().disabled).toBe(false));
    fireEvent.click(start());
    expect(await who("Vela")).toBe("Kuba (you)");
    expect(await who("Bolt")).toBe("Ola K");
  });
});

describe.each(["browser", "desktop"])("A player whose lobby closes while they type a new name, %s", (where) => {
  const roles: Role[] = [{ name: "Vela", colour: "#A98BFF", lines: 2, playedBy: "Ola", kept: 0 }];
  const lobby = async () => {
    const d = where === "browser" ? browser() : desktopPlayer();
    render(<App platform={d.platform} />);
    if (where === "desktop") await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit({ status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", people: [OLA], roles, recording: false }));
    if (where === "desktop") fireEvent.click(await screen.findByRole("link", { name: "Lobby" }));
    return { d, name: within(await screen.findByRole("complementary", { name: "Party" })).getByLabelText("Name") };
  };

  it("the name goes to the party when the recording starts", async () => {
    const { d, name } = await lobby();
    fireEvent.change(name, { target: { value: "Ola K" } });
    act(() => d.player.emit({ recording: true }));
    expect(await who("Vela")).toBe("Ola (you)");
    expect(d.player.renames).toEqual(["Ola K"]);
    act(() => d.player.emit({ name: "Ola K", roles: [{ ...roles[0], playedBy: "Ola K" }] }));
    expect(await who("Vela")).toBe("Ola K (you)");
  });

  it("nothing goes when the name is the same, was sent already, or can't be a name", async () => {
    const { d, name } = await lobby();
    fireEvent.change(name, { target: { value: "Ola K" } });
    fireEvent.keyDown(name, { key: "Enter" });
    act(() => d.player.emit({ recording: true }));
    await who("Vela");
    expect(d.player.renames).toEqual(["Ola K"]);
    cleanup();
    for (const typed of ["Ola", "  "]) {
      const next = await lobby();
      fireEvent.change(next.name, { target: { value: typed } });
      act(() => next.d.player.emit({ recording: true }));
      await who("Vela");
      expect(next.d.player.renames).toEqual([]);
      cleanup();
    }
  });
});
