// Jakub, 17 Dec 23:54: "you can store metadata and display it at the end (fun stats like who did how many takes for
// each character etc.)".
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ResultScreen } from "../../client/ui/src/features/result/ResultScreen";
import { ExportScreen } from "./fakes/exportScreen";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { FakeExport, FakePlayer, PLAYER_IDLE } from "./fakes/platform";

const ROLES = [
  { name: "Vela", colour: "#A98BFF", lines: 3, playedBy: "Ola", kept: 3, takes: 9 },
  { name: "Rook", colour: "#F59E0B", lines: 2, playedBy: "Ola", kept: 2, takes: 3 },
  { name: "Bolt", colour: "#22C55E", lines: 4, playedBy: "Jakub", kept: 4, takes: 5 },
  { name: "Speaker 5", colour: "#9AA1AC", lines: 1, playedBy: null, kept: 0, takes: 0 },
];
const castRow = (name: string) => within(screen.getByRole("list", { name: "Cast" })).getByText(name).closest("li") as HTMLElement;

describe("Take stats at the end (DUB-36)", () => {
  it("a player's Result shows each character's takes, and not who took the most", () => {
    render(<ResultScreen view={{ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: ROLES }}
      player={new FakePlayer()} onLobby={() => {}} />);
    expect(within(castRow("Vela")).getByText("9 takes")).toBeTruthy();
    expect(within(castRow("Bolt")).getByText("5 takes")).toBeTruthy();
    expect(within(castRow("Speaker 5")).queryByText(/takes?$/)).toBeNull();
    // Jakub, 24 Dec: "I dont like this Most takes: .. stat".
    expect(screen.queryByText(/Most takes/)).toBeNull();
  });

  it("the host's Export shows the same", () => {
    render(<ExportScreen project="a" exporter={new FakeExport()} cast={ROLES} />);
    expect(within(castRow("Rook")).getByText("3 takes")).toBeTruthy();
    // Jakub, 24 Dec: "I dont like this Most takes: .. stat".
    expect(screen.queryByText(/Most takes/)).toBeNull();
  });

  it("one take reads as one take", () => {
    render(<ExportScreen project="a" exporter={new FakeExport()} cast={[{ ...ROLES[0], takes: 1 }]} />);
    expect(within(castRow("Vela")).getByText("1 take")).toBeTruthy();
  });

  it("a take says how many takes its line took", async () => {
    const sent: [string, number][] = [];
    const t = new PartyTakes([{ id: "2", startMs: 2000, endMs: 3000 }], (line, _at, _rec, tries) => { sent.push([line, tries]); });
    const rec = { rate: 48000, samples: new Float32Array(10) };
    await t.save("party", "2", 2100, rec);
    await t.save("party", "2", 2100, rec);
    await t.keep("party", "2");
    await t.save("party", "2", 2100, rec);
    await t.keep("party", "2");
    expect(sent).toEqual([["2", 1], ["2", 2], ["2", 3]]);
  });
});
