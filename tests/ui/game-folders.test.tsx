// Jakub, 22 Dec 04:04: "I'd rather each game had it's own uuid and the game's file and metadata would be stored in
// there. It should be stored in temp and removed once the game ends." (DUB-79) When a game ends, as the screens see it.
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { desktop, FakeExport, FakeMic, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose } from "./fakes/select";
import { hostParty, startSolo } from "./fakes/play";

afterEach(cleanup);

const PROJECT = { id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready" as const, percent: null };
const SCRIPT = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 1_000, endMs: 2_000, text: "Hi" }] };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const link = (name: string) => screen.getByRole("link", { name });
const confirm = (title: string, yes: string) => fireEvent.click(within(screen.getByRole("alertdialog", { name: title })).getByRole("button", { name: yes }));
const start = async () => {
  await waitFor(() => expect((button("Start recording") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button("Start recording"));
};

async function soloResult() {
  const d = desktop();
  const [takes, exporter] = [new FakeTakes(), new FakeExport()];
  d.projects.rows = [PROJECT];
  d.projects.scripts.a = SCRIPT;
  takes.lines.a = [{ id: "1", startMs: 1_000, endMs: 2_000 }];
  render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter }} />);
  await startSolo();
  takes.calls.length = 0; // only the game's own calls, not the clean up at the start (DUB-145)
  await choose(() => screen.getByLabelText("Project"), "a");
  await start();
  await waitFor(() => expect((button(/^Finish early/) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button(/^Finish early/));
  confirm("Finish early?", "Finish");
  await screen.findByRole("button", { name: "Back to lobby" });
  return { ...d, takes, exporter };
}

async function partyGame() {
  const d = hostingDesktop(JAKUB, "online");
  const takes = new FakeTakes();
  d.projects.rows = [PROJECT];
  d.projects.scripts.a = SCRIPT;
  render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter: new FakeExport() }} />);
  await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
  takes.calls.length = 0;
  await choose(() => screen.getByLabelText("Project"), "a");
  await start();
  // Vela keeps her original voice.
  confirm("Start recording?", "Start recording");
  await screen.findByRole("button", { name: "End recording" });
  return { ...d, takes };
}

async function partyResult() {
  const d = await partyGame();
  fireEvent.click(button("End recording"));
  await screen.findByRole("button", { name: "Back to lobby" });
  act(() => d.host.emit({ recording: false }));
  return d;
}

describe("A game's takes", () => {
  it("stay on Result, also after looking at Projects", async () => {
    const { takes } = await soloResult();
    fireEvent.click(link("Projects"));
    await screen.findByRole("heading", { level: 1, name: "Projects" });
    fireEvent.click(button("Back"));
    await screen.findByRole("button", { name: "Back to lobby" });
    expect(takes.calls.filter((c) => c === "start")).toHaveLength(1);
    expect(takes.calls).not.toContain("end");
  });

  it("go on Back to lobby, after saying so when nothing is exported; Result goes too", async () => {
    const { takes } = await soloResult();
    fireEvent.click(button("Back to lobby"));
    const ask = screen.getByRole("alertdialog", { name: "Back to the lobby?" });
    expect(ask.textContent).toContain("This game isn't exported yet. Its takes are lost.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(takes.calls).not.toContain("end");
    fireEvent.click(button("Back to lobby"));
    confirm("Back to the lobby?", "Back to lobby");
    await screen.findByRole("button", { name: "Start recording" });
    expect(takes.calls.at(-1)).toBe("end");
    // Back doesn't lead there.
    await waitFor(() => expect((button("Back") as HTMLButtonElement).disabled).toBe(true));
  });

  it("go on Stop dubbing", async () => {
    const d = desktop();
    const takes = new FakeTakes();
    d.projects.rows = [PROJECT];
    d.projects.scripts.a = SCRIPT;
    takes.lines.a = [{ id: "1", startMs: 1_000, endMs: 2_000 }];
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic() }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "a");
    await start();
    await screen.findByRole("button", { name: /^Finish early/ });
    fireEvent.click(link("Projects"));
    expect(screen.getByRole("alertdialog").textContent).toContain("The takes so far are lost.");
    confirm("Stop dubbing?", "Stop dubbing");
    await screen.findByRole("heading", { level: 1, name: "Projects" });
    expect(takes.calls).toContain("end");
  });

  it("go on Back to lobby in a party", async () => {
    const { takes } = await partyResult();
    expect(takes.calls).not.toContain("end");
    fireEvent.click(button("Back to lobby"));
    confirm("Back to the lobby?", "Back to lobby");
    await screen.findByRole("button", { name: "Start recording" });
    expect(takes.calls.at(-1)).toBe("end");
    expect(link("Result").getAttribute("aria-disabled")).toBe("true");
  });

  it("stay while a party still records, though the host goes from Result to the lobby", async () => {
    const { takes } = await partyGame();
    fireEvent.click(link("Result"));
    fireEvent.click(await screen.findByRole("button", { name: "Back to lobby" }));
    expect(screen.getByRole("alertdialog").textContent).not.toContain("lost");
    confirm("Back to the lobby?", "Back to lobby");
    await waitFor(() => expect(link("Lobby").getAttribute("aria-current")).toBe("page"));
    expect(takes.calls).not.toContain("end");
  });

  it("go when the lobby closes, after asking even with nobody connected", async () => {
    const { takes, host } = await partyResult();
    fireEvent.click(link("Lobby"));
    fireEvent.click(await screen.findByRole("button", { name: "Close lobby" }));
    expect(screen.getByRole("alertdialog", { name: "Close the lobby?" }).textContent).toContain("The game's takes are lost.");
    expect(takes.calls).not.toContain("end");
    confirm("Close the lobby?", "Close the lobby");
    await waitFor(() => expect(host.leaves).toBe(1));
    expect(takes.calls).toContain("end");
  });
});
