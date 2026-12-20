// Jakub, 17 Dec 23:54: "in any table that exists in the app. Apply the following: numbers justified to right, strings
// justified to left, timestamps/statuses/icon cols justified to the middle".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { hostParty } from "./fakes/play";
import { App } from "../../client/ui/src/App";
import { SessionScreen } from "../../client/ui/src/features/session/SessionScreen";
import { FakeVideos, JAKUB, desktop, hostingDesktop } from "./fakes/platform";
import { choose } from "./fakes/select";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

// What each column holds, by its header. Columns with no header (buttons) aren't checked.
const KIND: Record<string, "num" | "text" | "mid"> = {
  "#": "num", Characters: "num", Size: "num", Lines: "num", Kept: "num",
  Name: "text", Cast: "text", Character: "text", Player: "text", "Played by": "text", Text: "text",
  Length: "mid", Edited: "mid", Saved: "mid", In: "mid", Colour: "mid", Status: "mid", "Clips sent": "mid", "Connected for": "mid",
};
const kind = (el: Element) => (el.classList.contains("c-num") ? "num" : el.classList.contains("c-mid") ? "mid" : "text");

function check(th: Element, rows: Element[]) {
  expect(rows.length).toBeGreaterThan(0);
  const heads = [...th.children];
  heads.forEach((h, j) => {
    const name = h.textContent?.trim() ?? "";
    if (!name) return;
    expect(KIND[name], `a kind for column "${name}"`).toBeDefined();
    expect(kind(h), `header "${name}"`).toBe(KIND[name]);
    for (const r of rows) expect(kind(r.children[j]), `"${name}" cell`).toBe(KIND[name]);
  });
}

const PROJECT = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready" as const, percent: null, characters: 1, lines: 1 };
const SCRIPT = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 1_000, endMs: 2_000, text: "Hold" }] };

describe("Table columns line up by what they hold (DUB-33)", () => {
  it("the stylesheet: numbers right, times, statuses and icons in the middle", () => {
    expect(css).toMatch(/\n\.c-num\{[^}]*text-align:right[^}]*justify-self:end/);
    expect(css).toMatch(/\n\.c-mid\{[^}]*text-align:center[^}]*justify-self:center/);
  });

  it("Projects", async () => {
    const d = desktop();
    d.projects.rows = [PROJECT];
    render(<App platform={d.platform} />);
    await screen.findByText("Pilot", { selector: "[data-name]" });
    check(document.querySelector(".th")!, [...document.querySelectorAll(".tr[data-project]")]);
  });

  it("Dubbed videos", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [{ folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: ["Vela, Ola"], lengthMs: 60_000, dubbedMs: Date.now() }];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Dubbed videos" }));
    await screen.findAllByRole("row");
    check(document.querySelector(".th")!, screen.getAllByRole("row").filter((r) => r.classList.contains("tr")));
  });

  it("the line editor's characters and lines", async () => {
    const d = desktop();
    d.projects.rows = [PROJECT];
    d.projects.scripts.p = SCRIPT;
    render(<App platform={d.platform} />);
    const name = await screen.findByText("Pilot", { selector: "[data-name]" });
    fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
    const chars = await screen.findByRole("listbox", { name: "Characters" });
    check(chars.previousElementSibling!, [...chars.querySelectorAll(".ed-row")]);
    const lines = screen.getByRole("listbox", { name: "Lines" });
    check(lines.previousElementSibling!, [...lines.querySelectorAll(".ed-row")]);
  });

  it("the host's cast in the lobby", async () => {
    const d = hostingDesktop(JAKUB, "online");
    d.projects.rows = [PROJECT];
    d.projects.scripts.p = SCRIPT;
    render(<App platform={d.platform} />);
    await hostParty(d.host);
    await choose(() => screen.getByLabelText("Project"), "p");
    await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
    const row = document.querySelector('[data-character="Vela"]')!;
    check(row.parentElement!.querySelector(".th")!, [row]);
  });

  it("Progress while recording", () => {
    render(<SessionScreen view={{ status: "open", code: "K", joinLink: null, players: [], recording: true, cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 }] }}
      script={SCRIPT} hostName="Jakub" onRecord={() => {}} />);
    check(screen.getAllByRole("row")[0], screen.getAllByRole("row").slice(1));
  });
});

// Found playing online, 18 Dec: with no gap a right-aligned "Lines" ran into "Played by" ("LinesPlayed by"),
// and the lobby's code buttons cut off "New code" in a narrow side panel.
describe("Table columns and code buttons keep their space (DUB-34)", () => {
  it("header and rows leave a gap between columns", () => {
    expect(css).toMatch(/\.th\{[^}]*column-gap:\s*\d+px/);
    expect(css).toMatch(/\.tr\{[^}]*column-gap:\s*\d+px/);
  });

  // Found in the player's lobby, 18 Dec: its cast rows are .person rows, and read "3You".
  it("lobby rows (cast and people) leave a gap between columns too", () => {
    expect(css).toMatch(/\.person\{[^}]*column-gap:\s*\d+px/);
  });

  it("the code buttons wrap instead of running out of the panel", () => {
    expect(css).toMatch(/\.code-actions\{[^}]*flex-wrap:\s*wrap/);
  });
});
