// DUB-18: regression tests for the 15 Dec review findings. Each failed before its fix.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { effectiveCuts, partsWithout } from "../../client/ui/src/features/editor/cuts";
import { fitName } from "../../client/ui/src/features/projects/format";
import { browser, desktop, desktopPlayer } from "./fakes/platform";
import { openSettings } from "./fakes/settings";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { hostParty } from "./fakes/play";

async function editor(p: Project, script?: Script) {
  const d = desktop();
  d.projects.rows = [p];
  if (script) d.projects.scripts[p.id] = script;
  render(<App platform={d.platform} />);
  const name = await screen.findByText(p.name, { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: `Edit ${p.name}` }));
  await screen.findByLabelText(`${p.name} video`);
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Characters" })).toBeTruthy());
  return d;
}

const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };

function cutOnTimeline(from: number, to: number) {
  const o = document.querySelector("[data-original]") as HTMLElement;
  o.getBoundingClientRect = () => ({ left: 0, right: 2400, top: 0, bottom: 28, width: 2400, height: 28, x: 0, y: 0, toJSON() {} });
  const ev = (type: string, x: number) => fireEvent(o, new MouseEvent(type, { bubbles: true, clientX: x, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
  ev("pointerdown", from * 40);
  ev("pointermove", to * 40);
  ev("pointerup", to * 40);
  fireEvent.click(within(screen.getByRole("region", { name: "Timeline" })).getByRole("button", { name: /^Delete \d/ }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete and save" }));
}

describe("Line editor: a failed cut (DUB-18 review)", () => {
  it("#3 says the cut failed and keeps the marked parts", async () => {
    const d = await editor(pilot);
    cutOnTimeline(10, 20);
    await screen.findByText("Making the video without the cut parts");
    // The desktop sends the old row back, still ready, with the error.
    act(() => { d.projects.update("p", { state: "ready", percent: null, error: "@copy_missing" }); });
    await waitFor(() => expect(screen.queryByText("Making the video without the cut parts")).toBeNull());
    expect(screen.queryByText("Successfully saved, and the marked parts are deleted.")).toBeNull();
    expect(screen.getByText("Failed to make the video without the cut parts because the project's copy of the video is missing.")).toBeTruthy();
    expect(document.querySelectorAll("[data-cut]").length).toBeGreaterThan(0);
  }, 15_000);

  it("#3 the Projects row shows a failed cut's reason", async () => {
    const d = desktop();
    d.projects.rows = [{ ...pilot, error: "@disk_full" }];
    render(<App platform={d.platform} />);
    expect(await screen.findByText("Your disk is full.")).toBeTruthy();
  });
});

describe("Desktop: one party at a time (DUB-18 review)", () => {
  const JOINED = { status: "joined" as const, code: "KXR-428", me: 1, hostName: "Marek", people: [{ peer: 1, name: "Jakub", device: "desktop" as const, connected: true }] };
  const OPEN = { status: "open" as const, code: "PSG-426", joinLink: "http://localhost:8080/j/PSG-426", players: [] };

  it("#6 after a party you joined ends, hosting shows your own lobby", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(JOINED));
    act(() => d.player.emit({ status: "ended", ended: "lobby_closed" }));
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    expect(document.querySelector(".footer-status")!.textContent).toBe("Marek closed the party.");
    fireEvent.click(await screen.findByRole("button", { name: "Join another party" }));
    await hostParty(d.host, OPEN);
    await waitFor(() => expect(document.querySelector(".footer-status")!.textContent).not.toContain("closed the party"));
    expect(screen.getByText("Lobby PSG-426")).toBeTruthy();
    expect(screen.getByText("PSG-426", { selector: "#code" })).toBeTruthy();
  });
});

describe("Lines recognition model download (DUB-18 review)", () => {
  it("#7 leaving Settings and coming back shows the download still running, and doesn't start another", async () => {
    const d = desktop();
    d.speech.ready = false;
    render(<App platform={d.platform} />);
    await openSettings("Models");
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    act(() => d.speech.step(10));
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    await openSettings("Models");
    const bar = await screen.findByRole("progressbar", { name: "Downloading the models" }) as HTMLProgressElement;
    expect(bar.value).toBe(10);
    expect(screen.queryByRole("button", { name: "Download models" })).toBeNull();
    act(() => d.speech.step(40));
    expect(bar.value).toBe(40);
    await act(async () => d.speech.finish());
    expect(await screen.findByRole("button", { name: "Remove models" })).toBeTruthy();
    expect(d.speech.downloads).toBe(1);
  });
});

describe("Browser player on a phone (DUB-18 review)", () => {
  it("#8 the sidebar starts collapsed in a phone-sized window", async () => {
    const before = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("max-width: 720px"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      // The web version has no sidebar any more (Jakub, 19 Dec 20:12): a narrow desktop window.
      render(<App platform={desktop().platform} />);
      expect((await screen.findByRole("button", { name: "Expand sidebar" })).getAttribute("aria-expanded")).toBe("false");
    } finally { window.matchMedia = before; }
  });

  it("#8 the stylesheet stacks the lobby in one column on a phone", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/@media \(max-width:900px\)\{\.panes\{flex-direction:column;overflow:auto/);
  });
});

describe("Projects: answers that come after their own events (DUB-18 review)", () => {
  it("#9 Try again that fails at once doesn't leave the row stuck on Making playback copy", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "c", name: "cut", lengthMs: null, editedMs: Date.now(), state: "unfinished", percent: null }];
    // The copy fails before the command's answer arrives (the desktop starts the work first).
    d.projects.retry = async (id: string) => {
      const answer = { ...d.projects.rows[0], state: "copying" as const, percent: 0 };
      d.projects.update(id, { state: "unreadable", percent: null });
      return answer;
    };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again cut" }));
    await waitFor(() => expect(screen.getByText("This video can't be read")).toBeTruthy());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Copying files…")).toBeNull();
  });

  it("#9 a cut that fails at once doesn't leave the editor covered", async () => {
    const d = await editor(pilot);
    d.projects.recut = async (id: string) => {
      const answer = { ...pilot, state: "copying" as const, percent: 0 };
      d.projects.update(id, { state: "ready", percent: null, error: "@no_part_left" });
      return answer;
    };
    cutOnTimeline(10, 20);
    await waitFor(() => expect(screen.getByText("Failed to make the video without the cut parts because no part of the video would be left.")).toBeTruthy());
    expect(screen.queryByText("Making the video without the cut parts")).toBeNull();
  });
});

describe("Projects: stopping (DUB-18 review)", () => {
  it("#10 a download or line finding can be stopped, then the project can be deleted", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "y", name: "Trailer", lengthMs: null, editedMs: Date.now(), state: "downloading", percent: 12 }];
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Stop Trailer" }));
    await waitFor(() => expect(d.projects.stopped).toEqual(["y"]));
    await waitFor(() => expect((screen.getByRole("button", { name: "Delete Trailer" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText("Unfinished, try again")).toBeTruthy();
  });
});

describe("New project: default names (DUB-18 review)", () => {
  it("#12 a YouTube title over 80 characters, or with a tab, becomes a name that fits", () => {
    const long = "A".repeat(70) + " and then the rest of a very long title";
    expect(fitName(long).length).toBeLessThanOrEqual(80);
    expect(fitName(long).endsWith("…")).toBe(true);
    expect(fitName("Space\tPirates\n trailer ")).toBe("Space Pirates trailer");
  });
});

describe("Small windows (DUB-18 review)", () => {
  it("#14 a dialog taller than the window scrolls, so its buttons can be reached", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.dialog\{[^}]*max-height:calc\(100vh - 108px\);overflow:auto/);
  });

  it("#14 project names keep room in a narrow window", async () => {
    const d = desktop();
    d.projects.rows = [pilot];
    render(<App platform={d.platform} />);
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement;
    expect(row.style.gridTemplateColumns.startsWith("minmax(160px")).toBe(true);
  });
});

const FOUND: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#22C55E" }],
  lines: [
    { id: "a", character: "v", startMs: 1_000, endMs: 3_000, text: "Engines up." },
    { id: "b", character: "b", startMs: 5_520, endMs: 8_320, text: "Reactor at ninety." },
    { id: "c", character: "v", startMs: 9_000, endMs: 11_000, text: "Hold the reactor." },
    { id: "d", character: "b", startMs: 12_000, endMs: 14_000, text: "Copy." },
  ],
};
const lineRows = () => within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option");
const footer = () => document.querySelector(".footer-status [role=status]")?.textContent ?? "";

describe("Line editor: editing (DUB-18 review)", () => {
  it("#15 clicking into In and Out and away doesn't change the line's times", async () => {
    const d = await editor(pilot, FOUND);
    fireEvent.click(lineRows()[1]);
    const form = screen.getByRole("region", { name: "Selected line" });
    for (const l of ["Start", "End"]) { const f = within(form).getByLabelText(l); fireEvent.focus(f); fireEvent.blur(f); }
    expect(footer()).not.toContain("Not saved");
    fireEvent.keyDown(within(form).getByLabelText("End"), { key: "Enter" });
    expect(footer()).not.toContain("Not saved");
    void d;
  });
});

describe("Line editor: search and ticks (DUB-18 review)", () => {
  it("#16 Tick all ticks only the lines the search shows", async () => {
    await editor(pilot, FOUND);
    fireEvent.change(screen.getByLabelText("Search lines"), { target: { value: "reactor" } });
    expect(lineRows()).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("Tick all lines"));
    expect(screen.getByRole("button", { name: "Remove 2 lines" })).toBeTruthy();
    expect((screen.getByLabelText("Tick all lines") as HTMLInputElement).checked).toBe(true);
  });
});

describe("Line editor: keys (DUB-18 review)", () => {
  it("#17 arrow keys on a splitter resize it and leave the selected line alone", async () => {
    await editor(pilot, FOUND);
    fireEvent.click(lineRows()[1]);
    const bar = screen.getByRole("separator", { name: "Resize characters table" });
    bar.focus();
    fireEvent.keyDown(bar, { key: "ArrowDown" });
    expect(lineRows()[1].getAttribute("aria-selected")).toBe("true");
  });
});

describe("Line editor: following (DUB-18 review)", () => {
  // Jakub, 19 Dec 22:18: "when you select a line in table in lines editor it should not only focus it horizontally but also
  // vertically so you can see that line in the timeline".
  it("picking a line scrolls the timeline up or down to its track, clear of the ruler, and no further than needed", async () => {
    const many = { ...FOUND, characters: Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, name: `Person ${i + 1}`, colour: "#8A63F4" })),
      lines: [7, 0, 1].map((c, i) => ({ id: `n${i}`, character: `c${c}`, startMs: 1000 + i * 2000, endMs: 2000 + i * 2000, text: `Line ${i}` })) };
    await editor(pilot, many);
    const tracks = screen.getByLabelText("Timeline tracks");
    // 130 px of tracks: a 26 px ruler that stays, then Original and the characters, 33 px each.
    Object.defineProperty(tracks, "clientHeight", { configurable: true, value: 130 });
    Object.defineProperty(tracks.querySelector(".tl-ruler")!, "offsetHeight", { configurable: true, value: 26 });
    tracks.getBoundingClientRect = () => ({ top: 500, bottom: 630 }) as DOMRect;
    for (const lane of tracks.querySelectorAll<HTMLElement>("[data-lane-at]")) {
      const at = 26 + 33 * (1 + Number(lane.dataset.laneAt));
      lane.getBoundingClientRect = () => ({ top: 500 + at - tracks.scrollTop, bottom: 500 + at + 33 - tracks.scrollTop }) as DOMRect;
    }
    fireEvent.click(lineRows()[0]);
    expect(tracks.scrollTop).toBe(26 + 33 * 9 - 130); // the 8th track's end at the bottom
    fireEvent.click(lineRows()[1]);
    expect(tracks.scrollTop).toBe(33); // the 1st track right under the ruler
    fireEvent.click(lineRows()[2]);
    expect(tracks.scrollTop).toBe(33); // already in view
  });

  it("#18 the picked line scrolls into view and the timeline follows the playhead", async () => {
    const seen: string[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this.getAttribute("data-line") ?? ""); };
    const scroller = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get() { return 800; } });
    try {
      await editor(pilot, FOUND);
      const v = screen.getByLabelText("Pilot video") as HTMLVideoElement;
      fireEvent.click(lineRows()[3]);
      expect(seen).toContain("d");
      const tracks = screen.getByLabelText("Timeline tracks");
      // Since DUB-214 only Follow playhead does it for the video's own moves.
      fireEvent.click(screen.getByLabelText("Follow playhead"));
      v.currentTime = 55;
      act(() => { v.dispatchEvent(new Event("timeupdate")); v.dispatchEvent(new Event("seeked")); });
      await waitFor(() => expect(tracks.scrollLeft).toBeGreaterThan(1000));
    } finally {
      Element.prototype.scrollIntoView = before;
      if (scroller) Object.defineProperty(HTMLElement.prototype, "clientWidth", scroller);
    }
  });
});

describe("Line editor: small window (DUB-18 review)", () => {
  it("#19 saved panel sizes give way so the video and lines keep room", async () => {
    localStorage.setItem("letsdubit.editor.sizes", JSON.stringify({ w: 900, ch: 600, tl: 560 }));
    try {
      await editor(pilot, FOUND);
      const body = document.querySelector(".editor-body") as HTMLElement;
      expect(body.style.gridTemplateColumns).toBe("minmax(min(300px, 100% - 481px), 900px) 1px minmax(480px, 1fr)");
      const timeline = screen.getByRole("separator", { name: "Resize timeline" }).nextElementSibling as HTMLElement;
      // 30% of the window, or what the video and the line's form leave (DUB-214). jsdom can't write a max() out.
      expect(timeline.getAttribute("style")).toMatch(/min\(560px.*30vh.*424px/);
    } finally { localStorage.removeItem("letsdubit.editor.sizes"); }
  });
});

describe("Line editor: character names (DUB-18 review)", () => {
  it("#20 a name another character has is refused at once, and undo clears an error", async () => {
    const d = await editor(pilot, FOUND);
    const chars = () => within(screen.getByRole("listbox", { name: "Characters" })).getAllByRole("option");
    fireEvent.click(within(chars()[1]).getByText("Bolt"));
    const field = screen.getByLabelText("Character name");
    fireEvent.change(field, { target: { value: "vela" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.getByText("Another character is called vela.")).toBeTruthy();
    expect(within(chars()[1]).getByText("Bolt")).toBeTruthy();
    expect(footer()).not.toContain("Not saved");
    // An error from Save goes away with Undo.
    d.projects.failSave = "@character_twice\u001fname\u001fx";
    fireEvent.click(screen.getByRole("button", { name: "Add character" }));
    fireEvent.keyDown(screen.getByLabelText("Character name"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Failed to save because two characters are called x.");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(screen.queryByText("Failed to save because two characters are called x.")).toBeNull();
  });
});

describe("Cut preview matches the cut (DUB-18 review)", () => {
  it("#21 a bit under 1 s left between two cuts goes too, and so does a line in it", () => {
    // Cuts 10-20 s and 20.5-30 s leave 20-20.5 s, which is dropped when the video is made.
    expect(partsWithout([[0, 60_000]], [[10_000, 20_000], [20_500, 30_000]])).toEqual([[0, 10_000], [30_000, 60_000]]);
    expect(effectiveCuts([[0, 60_000]], [[10_000, 20_000], [20_500, 30_000]])).toEqual([[10_000, 30_000]]);
    // In an already cut video, a bit under 1 s left before a join goes too.
    expect(effectiveCuts([[0, 10_000], [40_000, 60_000]], [[5_000, 9_500]])).toEqual([[5_000, 10_000]]);
  });
});

describe("Line editor: while the new video is made (DUB-18 review)", () => {
  it("#22 keys don't edit the lines under the Making the video cover", async () => {
    await editor(pilot, FOUND);
    fireEvent.click(lineRows()[1]);
    cutOnTimeline(30, 40);
    await screen.findByText("Making the video without the cut parts");
    fireEvent.keyDown(document.body, { key: "o" });
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(lineRows()[1].getAttribute("aria-selected")).toBe("true");
    // O would have moved line 2's Out to the playhead (0:00).
    expect(screen.getAllByText("Reactor at ninety.").length).toBeGreaterThan(0);
    expect(lineRows()).toHaveLength(4);
  });
});

describe("Desktop: one party at a time, part 2 (DUB-18 review)", () => {
  const JOINED = { status: "joined" as const, code: "KXR-428", me: 1, hostName: "Marek", people: [{ peer: 1, name: "Jakub", device: "desktop" as const, connected: true }] };
  const OPEN = { status: "open" as const, code: "PSG-426", joinLink: "http://localhost:8080/j/PSG-426", players: [] };

  // DUB-36: one Play item; Play shows the party you're in, so there is no Host or Join card to reach.
  it("#23 in someone's party, Play shows their lobby and no Host a party", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(JOINED));
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    expect(await screen.findByText("Marek's party")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Host a party" })).toBeNull();
  });

  it("#24 #25 while you host, Play shows your lobby and no Join a party", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    await hostParty(d.host, OPEN);
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    expect(await screen.findByText("PSG-426", { selector: "#code" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Join a party" })).toBeNull();
  });

  it("#26 a player can leave the party from the lobby", async () => {
    const d = desktopPlayer();
    render(<App platform={d.platform} />);
    await screen.findByRole("link", { name: "Play" });
    act(() => d.player.emit(JOINED));
    fireEvent.click(screen.getByRole("link", { name: "Lobby" }));
    fireEvent.click(await screen.findByRole("button", { name: "Leave party" }));
    await waitFor(() => expect(d.player.leaves).toBe(1));
    act(() => d.player.emit({ status: "idle", people: [], me: null }));
    expect(await screen.findByRole("form", { name: "Join a party" })).toBeTruthy();
  });

  it("#26 a browser player can leave too", async () => {
    const b = browser();
    render(<App platform={b.platform} />);
    await screen.findByLabelText("Name");
    act(() => b.player.emit(JOINED));
    fireEvent.click(await screen.findByRole("button", { name: "Leave party" }));
    await waitFor(() => expect(b.player.leaves).toBe(1));
  });
});
