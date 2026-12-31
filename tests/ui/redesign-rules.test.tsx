// DUB-81: the rules every screen shares (Jakub's comments on the canvas, 22 Dec).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { andPeople, peopleList } from "../../client/ui/src/components/peopleList";
import { Dialog } from "../../client/ui/src/components/Dialog";
import { SearchField } from "../../client/ui/src/components/Field";
import { StatusBar } from "../../client/ui/src/components/StatusBar";
import { desktop, FakeMic, FakeTakes } from "./fakes/platform";
import { inEnglish } from "./fakes/inEnglish";
import { startSolo } from "./fakes/play";

const src = resolve(__dirname, "../../client/ui/src");
const css = readFileSync(resolve(src, "components/app.css"), "utf8");
/** The last word on `property` in the rules whose selector list has exactly `selector`. */
function value(selector: string, property: string): string | undefined {
  let found: string | undefined;
  for (const [, list, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!list.replace(/\/\*[\s\S]*?\*\//g, "").split(",").some((s) => s.trim() === selector)) continue;
    const m = body.match(new RegExp(`(?:^|;)\\s*${property}:([^;]+)`));
    if (m) found = m[1].trim();
  }
  return found;
}
const px = (v: string | undefined) => (v ?? "0").split(" ").map((n) => parseFloat(n));
afterEach(cleanup);

// "This radius should be calculated based on outer radius (parent's)"; "check padding from every side and apply corner
// radius accordingly"; "this rule has to apply to everything". The border counts too, and nothing goes under 4.
describe("Corners (AC2)", () => {
  /** [top, right, bottom, left] of a shorthand. */
  const sides = (v: string | undefined) => { const [t, r = t, b = t, l = r] = px(v); return [t, r, b, l]; };
  const inner = (box: string) => {
    const outer = px(value(box, "border-radius"))[0] - 1;
    const [t, r, b, l] = sides(value(box, "padding"));
    // At each corner the smaller gap decides, as an arc with the wider one would look thicker there.
    return [Math.min(t, l), Math.min(t, r), Math.min(b, r), Math.min(b, l)].map((gap) => Math.max(4, outer - gap));
  };
  const corners = (sel: string) => { const [a, b = a, c = a, d = b] = px(value(sel, "border-radius")); return [a, b, c, d]; };

  it("the first and last item of a menu follow the menu's corner, the ones between are 4", () => {
    const [tl, tr, br, bl] = inner(".menu");
    expect(px(value(".menu>.mi:first-child", "border-top-left-radius"))[0]).toBe(tl);
    expect(px(value(".menu>.mi:first-child", "border-top-right-radius"))[0]).toBe(tr);
    expect(px(value(".menu>.mi:last-child", "border-bottom-right-radius"))[0]).toBe(br);
    expect(px(value(".menu>.mi:last-child", "border-bottom-left-radius"))[0]).toBe(bl);
    expect(px(value(".mi", "border-radius"))[0]).toBe(4);
  });

  it("the switch between two or more choices", () => { expect(corners(".seg>button")).toEqual(inner(".seg")); });

  it("the icon in a pop-up: its left side is near the corners, its right side isn't", () => {
    const [tl, , , bl] = inner(".pop");
    expect(corners(".pop .note-icon")).toEqual([tl, 4, 4, bl]);
  });

  it("what sits 4 or more from an 8 px corner is 4", () => {
    for (const sel of [".fld-btn", ".fld-mask input", ".message .tb", ".tight .btn", ".tight .tb", ".tight .tp", ".tight .fld", ".srv-log-h>.btn", ".srv-log-bar .fld"]) expect([sel, corners(sel)[0]]).toEqual([sel, 4]);
  });
});

// Jakub, 22 Dec 18:29: "the distance of the card from each edge should be the same. gaps also consistant". The lobby had
// 8 above the cards, 24 on the other sides and 16 between them; Play, Library and Settings had 32 at the sides.
describe("Space around cards", () => {
  it("the lobby's and Result's cards are as far from every edge as from each other", () => {
    expect(value(".panes", "padding")).toBe("var(--edge)");
    expect(value(".panes", "gap")).toBe("var(--edge)");
  });

  it("every other screen uses the same distance at its sides, bottom and between cards", () => {
    expect(value(".scroll", "padding")).toBe("0 var(--edge) var(--edge)");
    expect(value(".play-main", "padding")).toBe("var(--edge)");
    for (const box of [".join", ".setup"]) expect(css).toMatch(new RegExp(`\\n\\${box}\\{[^}]*padding:var\\(--edge\\)`));
    for (const box of [".play-cards", ".settings", ".set-open"]) expect([box, value(box, "gap")]).toEqual([box, "var(--edge)"]);
    expect(value(".srv>.splitter", "margin")).toBe("0 calc((var(--edge) - 1px)/2)");
  });
});

// Jakub, 22 Dec 18:32 and 18:33, on Record in a 573 px wide browser window: "non responsive on scroll (maybe hide labels
// for buttons)", "Microphone input in wrong place", "there should be a little bit of spacing between logo and arrows",
// "no clear separation (at least a gray line) between list, list elements and the your take bottom part".
describe("Record and narrow windows", () => {
  /** What the stylesheet adds in windows up to `width` px. */
  const upTo = (width: number) => {
    const all: string[] = [];
    for (const m of css.matchAll(new RegExp(`@media \\(max-width:${width}px\\)\\{`, "g"))) {
      let depth = 1, i = m.index + m[0].length;
      const from = i;
      for (; depth; i++) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
      all.push(css.slice(from, i - 1));
    }
    return all.join("\n");
  };
  const record = inEnglish(readFileSync(resolve(src, "features/record/RecordScreen.tsx"), "utf8"));
  const preview = inEnglish(readFileSync(resolve(src, "features/record/HearMenu.tsx"), "utf8"));

  it("the lines go under the video and the screen scrolls, instead of being cut off", () => {
    const narrow = upTo(760);
    expect(narrow).toContain(".rec-body{flex-direction:column;overflow-y:auto}");
    expect(narrow).toMatch(/\.rec-lines\{[^}]*width:auto !important/);
    expect(narrow).toMatch(/\.rec \.footer\{flex-wrap:wrap;height:auto/);
    expect(value(".rec-slip", "flex-wrap")).toBe("wrap");
  });

  it("the buttons keep only their icons there, with the words still read out and on hover", () => {
    const hidden = upTo(1240).match(/\.btn:not\(\[data-record\]\)>\.btn-t\{([^}]*)\}/)?.[1];
    expect(hidden).toContain("clip-path:inset(50%)");
    expect(hidden).not.toContain("display:none");
    // Finish early has room for its words under the lines (DUB-134).
    for (const [name, where] of [["Leave for later", record], ["Preview", preview]]) {
      expect(where).toContain(`title="${name}"`);
      expect(where).toContain(`<span className="btn-t">${name}</span>`);
    }
    expect(record).toContain('title={done ? "Retake" : "Record"}');
  });

  // 22 Dec 20:09: "finish early no icon. No shortcuts for buttons in dubbing screen when recording solo". The hints were
  // hidden up to 1440 px, and the app opens at 1280.
  it("the shortcuts stay on the buttons in every window but a phone's, and every button has an icon", () => {
    for (const width of [1440, 1240, 760]) expect([width, /\.kbd[^{]*\{[^}]*display:none/.test(upTo(width))]).toEqual([width, false]);
    expect(upTo(480)).toMatch(/\.kbd\{display:none\}/);
    // With a message too, Next line stays in the smallest window: the words go, then it gets its own row.
    expect(upTo(1440)).toMatch(/\.footer:has\(\.message\) \.btn:not\(\[data-record\]\)>\.btn-t\{[^}]*clip-path/);
    expect(upTo(1240)).toContain(".rec .footer:has(.message){flex-wrap:wrap;height:auto");
    expect(upTo(1240)).toContain(".rec .footer-status:has(.message){order:-1;flex-basis:100%}");
    const bar = record.slice(record.indexOf("<StatusBar"), record.indexOf("</StatusBar>"));
    const buttons = [...(bar + preview.slice(preview.indexOf("className=\"hear\""))).matchAll(/<button type="button" className=(?:"btn|\{(?:busy|main|onward))[\s\S]*?<\/button>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(6);
    for (const b of buttons) { expect(b).toContain("<Icon name="); expect(b).toContain('className="kbd"'); }
  });

  it("the microphone and its level are side by side in the bottom bar, after the time", () => {
    const box = record.slice(record.indexOf("lead={<>"));
    expect(box.slice(0, box.indexOf("</div>"))).toMatch(/rec-now[\s\S]*className="rec-in"[\s\S]*aria-label="Microphone level"[\s\S]*label="Microphone"/);
    expect(record.match(/aria-label="Microphone level"/g)).toHaveLength(1);
  });

  it("a line between the video and the list, above the list and between its rows", () => {
    // The divider had no width in a row, so it never showed.
    expect(value(".splitter", "width")).toBe("1px");
    expect(value(".splitter", "background")).toBe("var(--line)");
    expect(value(".splitter.h", "width")).toBe("auto");
    expect(value(".rec-rows", "border-top")).toBe("1px solid var(--line)");
    expect(value(".rec-ln+.rec-ln::before", "height")).toBe("1px");
    expect(value(".rec-ln+.rec-ln::before", "background")).toBe("var(--line)");
  });

  it("the logo keeps a distance from the arrows, and the title stays in the middle", () => {
    expect(value(".titlebar-brand", "margin-right")).toBe("16px");
    expect(css).toContain(".titlebar[data-web]>:is(.titlebar-back,.titlebar-controls){width:260px}");
  });

  it("Result keeps its video, and Progress its names", () => {
    expect(upTo(900)).toContain(".panes>.export-stage{min-height:240px}");
    expect(upTo(560)).toMatch(/\.progress-table>:is\(\.th,\.tr\)\{grid-template-columns:[^}]*!important/);
  });
});

// Jakub, 22 Dec 18:50: "The title should be dotted if it doesnt fit (hover to see full)", in one line.
describe("Dialog titles", () => {
  const LONG = "Riverdale - ups and downs of highschool";
  it("one line: only the name is cut, the words around it stay, and the whole title is on hover and read out", () => {
    render(<Dialog kind="delete" title={["Delete ", LONG, "?"]} />);
    const h = screen.getByRole("heading", { name: `Delete ${LONG}?` });
    expect(h.title).toBe(`Delete ${LONG}?`);
    expect(h.querySelector(".cut")!.textContent).toBe(LONG);
    expect(screen.getByRole("dialog", { name: `Delete ${LONG}?` })).toBeTruthy();
    expect(value(".dialog-h", "display")).toBe("flex");
    expect(value(".dialog-h", "white-space")).toBe("pre");
    expect(value(".cut", "text-overflow")).toBe("ellipsis");
  });

  it("every question about something with a name cuts the name, not the question", () => {
    for (const file of ["projects/ProjectsView.tsx", "projects/EditorScreen.tsx", "home/LibraryViews.tsx"]) {
      expect([file, readFileSync(resolve(src, "features", file), "utf8").match(/<ConfirmDialog[^>]*title=\{`[^`]*\.(name|project)\}[^`]+`\}/)]).toEqual([file, null]);
    }
  });
});

// Jakub, 22 Dec 20:22 and 20:24: "this has no Play title", "put it in the middle then like you're doing with lobby? And do
// the same for all the cards?".
describe("Every screen's title is in the middle of the top bar", () => {
  const title = () => document.querySelector(".titlebar-title")!.textContent;

  it("names Play, Projects, Library and Settings, and Singleplayer is Play", async () => {
    render(<App platform={{ ...desktop().platform, mic: new FakeMic(), takes: new FakeTakes() }} />);
    const side = await screen.findByRole("navigation", { name: "App" });
    for (const [link, name] of [["Projects", "Projects"], ["Library", "Library"], ["Settings", "Settings"], ["Play", "Play"]]) {
      fireEvent.click(within(side).getByRole("link", { name: link }));
      await waitFor(() => expect(title()).toBe(name));
    }
    await startSolo();
    expect(title()).toBe("Play");
  });

  it("no screen has a big heading of its own under it, and all start as far down as the lobby", () => {
    for (const file of ["play/PlayScreen", "projects/ProjectsView", "home/LibraryViews", "settings/SettingsView", "local-server/LocalServerScreen", "session/ProgressTable"]) {
      const text = readFileSync(resolve(src, `features/${file}.tsx`), "utf8");
      expect([file, text.includes('className="h1"')]).toEqual([file, false]);
      expect([file, /<h1 [^>]*className="sr"/.test(text)]).toEqual([file, true]);
    }
    expect(css).not.toMatch(/\n\.head\{/);
    expect(value(".under-head", "padding")).toBe("var(--edge) var(--edge) 16px");
    expect(value(".settings", "padding")).toBe("var(--edge) var(--edge) 0");
    expect(value(".sr+.scroll", "padding-top")).toBe("var(--edge)");
    expect(css).toMatch(/\n\.srv\{gap:0\}/);
  });
});

// Jakub, 22 Dec 20:18: "this buttons should be on the same level as the search input".
it("Import project and New project share a row with Search", () => {
  const view = inEnglish(readFileSync(resolve(src, "features/projects/ProjectsView.tsx"), "utf8"));
  const row = view.slice(view.indexOf('className="under-head"'), view.indexOf('className="scroll"'));
  for (const part of ["<SearchField", "Import project", "New project"]) expect(row).toContain(part);
  expect(value(".under-head", "display")).toBe("flex");
  expect(value(".under-head>.search", "margin-right")).toBe("auto");
});

// Jakub, 22 Dec 19:13: "projects list does not have hover effect like library does".
// Its hand (19:21) went on 26 Dec: one click does nothing on a row (DUB-171, mouse-cursors.test.tsx).
it("a row of Projects lights up under the mouse as one of Library does", () => {
  expect(css).toMatch(/\.tr:is\(\[data-open\],\[data-project\]\):hover\{background:/);
  expect(inEnglish(readFileSync(resolve(src, "features/projects/ProjectsView.tsx"), "utf8"))).toContain('className="tr" style={grid} data-project={p.id} data-open={p.state === "ready" || undefined}');
  expect(readFileSync(resolve(src, "features/home/LibraryViews.tsx"), "utf8")).toContain("data-open={plays(v) || undefined}");
});

// "I'd like the inputs to have the copy, clear (etc.) buttons integrated".
describe("Fields", () => {
  it("Clear is inside the field, only with text in it, and keeps the cursor there", () => {
    const set = vi.fn();
    const { rerender } = render(<SearchField label="Search projects" value="" onChange={set} />);
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    rerender(<SearchField label="Search projects" value="ola" onChange={set} />);
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(clear.closest(".fld")).toBe(screen.getByLabelText("Search projects").closest(".fld"));
    fireEvent.click(clear);
    expect(set).toHaveBeenCalledWith("");
    expect(document.activeElement).toBe(screen.getByLabelText("Search projects"));
  });
});

// "This notifications should be put into a frame … Also make it scrollable on demand but always keep the navigation
// buttons (so only the notifications scroll)".
describe("Status bar (AC8)", () => {
  const bar = () => screen.getByRole("status");
  it("each message in its own frame, problems first", () => {
    render(<StatusBar messages={[{ kind: "ok", text: "Saved" }, { kind: "warn", text: "Not saved" }, { kind: "err", text: "Disk full" }]} />);
    expect([...bar().querySelectorAll(".message")].map((m) => m.textContent)).toEqual(["Disk full", "Not saved", "Saved"]);
    expect(value(".message", "border")).toBe("1px solid var(--line)");
  });

  it("when they don't fit, arrows move the messages and the screen's buttons stay outside", () => {
    const wide = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(900);
    const room = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    render(<StatusBar messages={[{ kind: "ok", text: "Saved" }]}><button type="button">Next</button></StatusBar>);
    const box = bar();
    const moved = vi.fn();
    box.scrollBy = moved;
    expect((screen.getByRole("button", { name: "Earlier messages" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "More messages" }));
    expect(moved).toHaveBeenCalledWith(expect.objectContaining({ left: 240 }));
    act(() => { box.scrollLeft = 600; fireEvent.scroll(box); });
    expect((screen.getByRole("button", { name: "More messages" }) as HTMLButtonElement).disabled).toBe(true);
    expect(box.contains(screen.getByRole("button", { name: "Next" }))).toBe(false);
    wide.mockRestore();
    room.mockRestore();
  });

  it("no arrows when they fit, and no bar with nothing in it", () => {
    render(<StatusBar />);
    expect(screen.queryByRole("button", { name: "More messages" })).toBeNull();
    expect(document.querySelector("footer")!.hasAttribute("data-empty")).toBe(true);
    expect(value(".footer[data-empty]", "height")).toBe("0");
  });
});

describe("Dialogs", () => {
  it("an icon for the kind, the title, Close, and Esc closes", () => {
    const close = vi.fn();
    render(<Dialog kind="delete" title="Delete project?" onClose={close} actions={<button type="button">Delete</button>}>It can't be undone.</Dialog>);
    const box = screen.getByRole("dialog", { name: "Delete project?" });
    expect(box.querySelector("[data-icon=trash]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(2);
  });

  // "The players could be listed with commas and if there is more than 3 do ,... (X more)".
  it("people are listed with commas, three at most", () => {
    expect([1, 2, 3, 5].map((n) => peopleList(["Ola", "Sam", "Marek", "Jan", "Ewa"].slice(0, n)))).toEqual(["Ola", "Ola, Sam", "Ola, Sam, Marek", "Ola, Sam, Marek, … (2 more)"]);
    expect(andPeople(["Ola", "Sam"])).toBe("Ola and Sam");
  });
});

// On a phone the names in the cast were cut to one letter: the rule for it named rows that aren't there.
it("the cast's narrow layout is for the rows both lobbies draw", () => {
  expect(css).toMatch(/@media \(max-width:560px\)\{\.lobby-main>:is\(\.th,\.tr\)\{grid-template-columns:/);
  for (const f of ["features/lobby/LobbyScreen.tsx", "features/player/PlayerLobby.tsx"]) {
    const page = readFileSync(resolve(src, f), "utf8");
    expect(page).toMatch(/className="th" style=\{CAST_COLS\}/);
    expect(page).toMatch(/className="tr" style=\{CAST_COLS\}/);
  }
});

describe("Characters' colours", () => {
  // Pale colours made for the dark theme can't be read on white as they are.
  it("a character's name is darker on Light", () => {
    expect(css).toMatch(/\.who\{--who-text:light-dark\(color-mix\([^;]*#000000\),[^;]*;color:var\(--who-text\)/);
  });

  // "I dont like the purple background. It should be used as accent color to indicate the character you are using".
  it("Record's page has no character colour behind it, its slider and current line do", () => {
    expect(value(".rec", "background") ?? "").not.toMatch(/--who/);
    expect(css).toMatch(/\.rec-ln\[aria-current="step"\]\{[^}]*var\(--who\)/);
  });
});

// "The icons are supposed to be consistent in every screen": one set, drawn in one place.
// Besides it only the logo, the small picture of a theme and the curves on the start screens are drawn.
it("no screen draws its own icon", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(resolve(dir, e.name)) : e.name.endsWith(".tsx") ? [resolve(dir, e.name)] : []));
  const own = files(src).filter((f) => /<svg/.test(readFileSync(f, "utf8"))).map((f) => f.slice(src.length + 1).replaceAll("\\", "/")).sort();
  expect(own).toEqual(["components/Glow.tsx", "components/Icon.tsx", "features/settings/ThemePreview.tsx", "features/start/StartScreen.tsx"]);
});
