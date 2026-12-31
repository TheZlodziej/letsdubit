// DUB-165: the last small slips the testers found (24 Dec): 40, 41, 52, 81, 90, 106, 170, and a pasted wss:// address.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { LobbyScreen } from "../../client/ui/src/features/lobby/LobbyScreen";
import { othersAddress } from "../../client/ui/src/features/local-server/address";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }],
  lines: [
    { id: "1", character: "v", startMs: 2_000, endMs: 3_000, text: "One." },
    { id: "2", character: "b", startMs: 4_000, endMs: 6_000, text: "Two." },
    { id: "3", character: "v", startMs: 7_000, endMs: 8_000, text: "Three." },
  ],
};

describe("The lobby (40, 41)", () => {
  it("in a small window the character's name keeps the room, and who plays them goes under it", () => {
    const narrow = css.split("@container (max-width:440px)")[1];
    expect(css).toContain(".lobby-main{container-type:inline-size}");
    expect(narrow).toMatch(/^[^@]*\.lobby-main>:is\(\.th,\.tr\)\{grid-template-columns:14px minmax\(0,1fr\) 40px 68px !important/);
    expect(narrow).toMatch(/^[^@]*\.lobby-main>\.tr>:nth-child\(5\)\{grid-area:2\/2\/auto\/-1\}/);
  });

  // DUB-205, Jakub, 31 Dec: "cast and project overlaps each other sometimes". At every width, so not inside a media or container query.
  it("the Cast heading keeps its width beside a long project name", () => {
    expect(css).toMatch(/^\.cast-top>\.h2\{min-width:max-content\}$/m);
  });

  // Jakub, 26 Dec: "no dont do any flashing".
  it("nothing is said about projects until they are read", async () => {
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    let answer = () => {};
    const list = projects.list.bind(projects);
    projects.list = () => new Promise((ok) => { answer = () => void list().then(ok); });
    render(<LobbyScreen view={{ status: "idle", code: null, joinLink: null, players: [] }} mode="solo" name="Jakub" clipboard={{ write: async () => {} }} onClose={() => {}} onRemove={() => {}}
      projects={projects} project="p" onProject={() => {}} onDubAlone={() => {}} />);
    await act(async () => {});
    expect(document.body.textContent).not.toMatch(/No project|Pick a project|Reading|Loading/);
    act(() => answer());
    expect(await screen.findByText("Vela")).toBeTruthy();
    expect(screen.getByLabelText("Project").textContent).toBe("Pilot");
  });

  it("without a project it still asks for one", async () => {
    render(<LobbyScreen view={{ status: "idle", code: null, joinLink: null, players: [] }} mode="solo" name="Jakub" clipboard={{ write: async () => {} }} onClose={() => {}} onRemove={() => {}}
      projects={new FakeProjects()} project={null} onProject={() => {}} onDubAlone={() => {}} />);
    expect(await screen.findByText("Pick a project to see its characters here.")).toBeTruthy();
    expect(screen.getByText("No project is picked.")).toBeTruthy();
  });
});

// Jakub, 26 Dec: "keep the next line primary (or make it primary after recording so the colors guide you)".
describe("Record's main button (52)", () => {
  const main = () => [...document.querySelectorAll(".footer .btn.pri")].map((b) => b.getAttribute("title") ?? b.textContent!.replace("Enter", ""));
  async function record(state?: "recorded" | "later") {
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    const takes = new FakeTakes();
    takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    if (state === "recorded") await takes.save("p", "1", 1_900, {} as never);
    if (state === "later") await takes.later("p", "1", true);
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} />);
    await waitFor(() => expect(document.querySelectorAll(".rec-ln")).toHaveLength(3));
    fireEvent.click(document.querySelectorAll(".rec-ln")[0]);
  }

  it("is Record until the line has a take", async () => {
    await record();
    expect(main()).toEqual(["Record"]);
  });

  it.each(["recorded", "later"] as const)("is Next line once it's %s", async (state) => {
    await record(state);
    await waitFor(() => expect(main()).toEqual(["Next line"]));
  });

  it("keeps its word where the other buttons lose theirs", () => {
    const hidden = [...css.matchAll(/([^{}]*)\{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset\(50%\)\}/g)].map((m) => m[1]).filter((s) => s.includes(".btn-t"));
    expect(hidden).toHaveLength(2);
    for (const s of hidden) expect(s).toContain(".btn:not([data-record])>.btn-t");
  });
});

async function editor() {
  const d = desktop();
  d.projects.rows = [{ ...PILOT }];
  d.projects.scripts.p = structuredClone(SCRIPT);
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(document.querySelectorAll(".tl-block")).toHaveLength(3));
}
const rows = () => [...document.querySelectorAll(".ed-lines [data-line]")].map((r) => [r.querySelector(".who")!.textContent, r.lastElementChild!.textContent]);
const menuMerge = () => screen.getByRole("menuitem", { name: "Merge with next line" }) as HTMLButtonElement;

// Jakub, 26 Dec: "on timeline it should merge with character's next line, in table with the next row".
describe("Merge (90)", () => {
  it("on the timeline takes the character's own next line, without asking", async () => {
    await editor();
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Line at .*: One\./ }));
    fireEvent.click(menuMerge());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(rows()).toEqual([["Vela", "One. Three."], ["Bolt", "Two."]]);
  });

  it("on the timeline is off on the character's last line, though others speak later", async () => {
    await editor();
    fireEvent.contextMenu(screen.getByRole("button", { name: /^Line at .*: Two\./ }));
    expect(menuMerge().disabled).toBe(true);
  });

  it("in the table takes the next row, and asks first when it's another character's", async () => {
    await editor();
    const row = () => document.querySelector('.ed-lines [data-line="1"]')!;
    fireEvent.contextMenu(row());
    fireEvent.click(menuMerge());
    const ask = () => screen.getByRole("alertdialog", { name: "Merge with next line?" });
    expect(ask().textContent).toContain("The next line is Bolt. It becomes Vela.");
    fireEvent.click(within(ask()).getByRole("button", { name: "Cancel" }));
    expect(rows()).toHaveLength(3);

    fireEvent.click(row());
    fireEvent.click(within(screen.getByRole("region", { name: "Characters and lines" })).getAllByRole("button", { name: "Merge" }).at(-1)!);
    fireEvent.click(within(ask()).getByRole("button", { name: "Merge" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(rows()).toEqual([["Vela", "One. Two."], ["Vela", "Three."]]);
    // The same character's: no question.
    fireEvent.contextMenu(row());
    fireEvent.click(menuMerge());
    expect(rows()).toEqual([["Vela", "One. Two. Three."]]);
  });
});

describe("New project (81)", () => {
  it.each([[12_600, "0:13"], [12_400, "0:12"]])("a video of %i ms is as long in To as on its picture, and typing that keeps all of it", async (lengthMs, shown) => {
    const d = desktop();
    d.projects.preview = async () => ({ lengthMs, pictureUrl: "x.jpg" }) as never;
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = within(screen.getByRole("dialog", { name: "New project" }));
    fireEvent.click(dialog.getByRole("button", { name: "Select from files" }));
    const to = (await dialog.findByLabelText("To")) as HTMLInputElement;
    expect(document.querySelector(".picked-len")!.textContent).toBe(shown);
    expect(to.placeholder).toBe(shown);
    fireEvent.change(to, { target: { value: shown } });
    fireEvent.blur(to);
    fireEvent.blur(to);
    await waitFor(() => expect((dialog.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(dialog.getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(d.projects.parts).toEqual([undefined]));
  });
});

describe("Settings search (106)", () => {
  it.each([["nickname", "Name"], ["headset", "Microphone"], ["night", "Theme"], ["color", "Accent colour"], ["directory", "Projects folder"]])("“%s” finds %s", async (typed, found) => {
    render(<App platform={{ ...desktop().platform, mic: new FakeMic() }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.change(await screen.findByLabelText("Search settings"), { target: { value: typed } });
    const names = [...document.querySelectorAll(".set-open .set-name, .set-open h3")].filter((e) => !e.closest("[hidden]")).map((e) => e.textContent);
    expect(names).toContain(found);
  });
});

// Jakub asked for one address everywhere (26 Dec); the app takes any certificate of an IP address (DUB-164).
it("a pasted wss:// address made of numbers is shown and copied plain; one with a name stays whole", () => {
  expect(othersAddress("wss://192.168.18.210:6868")).toBe("192.168.18.210:6868");
  expect(othersAddress("wss://[fd00::20]:6767")).toBe("[fd00::20]:6767");
  // Without a port the plain one would be joined on 6767.
  for (const whole of ["wss://192.168.18.210", "wss://dub.example.net:8443"]) expect(othersAddress(whole)).toBe(whole);
});
