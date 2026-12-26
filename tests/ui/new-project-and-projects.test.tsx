// DUB-149: ten findings about New project and Projects (tests of 24 December).
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { linkProblem } from "../../client/ui/src/features/projects/link";
import { frameAt } from "../../client/ui/src/features/projects/PartPicture";
import type { Project } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const LINK = "https://youtu.be/dQw4w9WgXcQ";
const WRONG = "Paste a link to a YouTube video.";
const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const status = () => document.querySelector(".footer-status")!.textContent;
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

async function open(setup: (d: ReturnType<typeof desktop>) => void = () => {}) {
  const d = desktop();
  setup(d);
  render(<App platform={d.platform} />);
  const button = await screen.findByRole("button", { name: "New project" });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  return { d, dialog: screen.getByRole("dialog", { name: "New project" }) };
}
const picked = async (setup?: (d: ReturnType<typeof desktop>) => void) => {
  const o = await open(setup);
  fireEvent.click(within(o.dialog).getByRole("button", { name: "Select from files" }));
  await waitFor(() => expect(createButton(o.dialog).disabled).toBe(false));
  return o;
};
const createButton = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement;

describe("80: a YouTube link", () => {
  const field = async () => {
    const o = await open();
    fireEvent.click(within(o.dialog).getByRole("radio", { name: "YouTube" }));
    return { ...o, input: within(o.dialog).getByLabelText("YouTube link") as HTMLInputElement };
  };

  it("\"do not search for the video until enter is pressed\": a whole link typed is only looked up on Enter", async () => {
    const { d, dialog, input } = await field();
    for (let n = 1; n <= LINK.length; n++) {
      type(input, LINK.slice(0, n));
      expect(within(dialog).queryByRole("alert"), LINK.slice(0, n)).toBeNull();
    }
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(d.projects.looked).toEqual([]);
    fireEvent.keyDown(input, { key: "Enter" });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    expect(d.projects.looked).toEqual([LINK]);
  });

  it("\"unless its error check\": a wrong one says so while it's typed, under the field", async () => {
    const { d, dialog, input } = await field();
    type(input, "https://vimeo");
    const alert = within(dialog).getByRole("alert");
    expect(alert.textContent).toBe(WRONG);
    expect(alert.closest(".yt-box")).toBeTruthy();
    expect(input.closest(".fld")!.nextElementSibling).toBe(alert);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    type(input, "https://youtu.be/");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(d.projects.looked).toEqual([]);
  });

  it("a video that can't be opened says so under the field too", async () => {
    const { dialog, input } = await field();
    type(input, "https://youtu.be/private0000");
    fireEvent.keyDown(input, { key: "Enter" });
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("Failed to look up the video because the video isn't available on YouTube.");
    expect(alert.closest(".yt-box")).toBeTruthy();
  });

  it("takes every link the app takes, at every letter of it", () => {
    const id = "dQw4w9WgXcQ";
    for (const l of [`https://www.youtube.com/watch?v=${id}`, `  https://youtube.com/watch?feature=share&v=${id}&t=42s  `, `http://m.youtube.com/watch?v=${id}#t=10`,
      `https://music.youtube.com/watch?v=${id}&list=RD1`, `https://youtu.be/${id}?si=abc`, `youtu.be/${id}`, `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}?feature=share`, `https://www.youtube.com/embed/${id}`, `https://WWW.YouTube.com/watch?v=${id}`]) {
      for (let n = 0; n <= l.length; n++) expect(linkProblem(l.slice(0, n)), l.slice(0, n)).toBe("");
    }
    for (const l of ["hello", "https://vimeo.com/1", "https://www.youtube.com/@channel", "https://www.youtube.com/playlist?list=PL123", "https://youtube.com.evil.example/", `https://youtu.be/${id}x`, "file:///C:/a.mp4"]) {
      expect(linkProblem(l), l).toBe(WRONG);
    }
  });
});

/** Jakub, 25 Dec 23:12: "only sound and too short video errors appear differently. they should appear the same (like
 *  empty icon and then error in the same spot)." */
describe("140 and 166: every refused file looks the same", () => {
  const REFUSED = {
    "a video under a second": ["short.mp4", "“short.mp4” is shorter than 1 second. Pick another video."],
    "only sound": ["song.mp4", "Failed to open “song.mp4” because it has only sound and no picture. Pick another video."],
    "one that can't be read": ["unreadable.mp4", "Failed to open “unreadable.mp4” because its format can't be read. Pick another video."],
    "not a video": ["notes.txt", "“notes.txt” isn't a video. Use MP4, MOV, MKV, WEBM, AVI, M4V."],
  };
  const files = (d: ReturnType<typeof desktop>) => {
    const usual = d.projects.preview.bind(d.projects);
    d.projects.preview = async (path) => {
      if (path.endsWith("song.mp4")) throw "@only_sound";
      return { ...await usual(path), ...(path.endsWith("short.mp4") ? { lengthMs: 500 } : {}) };
    };
  };
  for (const [what, [file, says]] of Object.entries(REFUSED)) {
    it(`${what}: the empty area with its icon, and the error under its button`, async () => {
      const { d, dialog } = await open(files);
      d.picker.next = `C:\\${file}`;
      fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
      const error = await within(dialog).findByText(says);
      const box = dialog.querySelector(".drop")!;
      expect([...box.children].map((c) => c.textContent || c.getAttribute("data-icon"))).toEqual(["video", "Drop a video here", `Select from files${says}`]);
      expect(error.previousElementSibling!.textContent).toBe("Select from files");
      expect(within(dialog).queryByLabelText("From")).toBeNull();
      expect(createButton(dialog).disabled).toBe(true);
    });

    it(`${what}, dropped on a good video: the empty area is back, with the same error in it`, async () => {
      const { d, dialog } = await picked(files);
      type(within(dialog).getByLabelText("Name"), "My dub");
      act(() => d.picker.drag({ kind: "drop", paths: [`C:\\${file}`] }));
      const error = await within(dialog).findByText(says);
      expect(error.closest(".drop")).toBeTruthy();
      expect(error.previousElementSibling!.textContent).toBe("Select from files");
      expect(dialog.querySelector(".picked")).toBeNull();
      expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("My dub");
      expect(createButton(dialog).disabled).toBe(true);
    });
  }

  it("a YouTube video under a second is refused under the link", async () => {
    const { d, dialog } = await open();
    const look = d.projects.lookLink.bind(d.projects);
    d.projects.lookLink = async (text) => ({ ...await look(text), lengthMs: 500 });
    fireEvent.click(within(dialog).getByRole("radio", { name: "YouTube" }));
    const input = within(dialog).getByLabelText("YouTube link");
    type(input, LINK);
    fireEvent.keyDown(input, { key: "Enter" });
    expect((await within(dialog).findByRole("alert")).textContent).toBe("This video is shorter than 1 second. Paste another link.");
    expect(within(dialog).queryByLabelText("From")).toBeNull();
  });
});

describe("78: a part of the video", () => {
  it("a To before From keeps what was typed, and is marked", async () => {
    const { dialog } = await picked();
    const [from, to] = ["From", "To"].map((l) => within(dialog).getByLabelText(l) as HTMLInputElement);
    type(from, "100"); fireEvent.blur(from);
    type(to, "30"); fireEvent.blur(to);
    expect(to.value).toBe("0:30");
    expect(within(dialog).getByRole("alert").textContent).toBe("To must be at least 1 second after From.");
    expect(to.getAttribute("aria-invalid")).toBe("true");
    expect(createButton(dialog).disabled).toBe(true);
    type(to, "130"); fireEvent.blur(to);
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(to.hasAttribute("aria-invalid")).toBe(false);
    await waitFor(() => expect(createButton(dialog).disabled).toBe(false));
  });

  it("the picture shows the time in the field being used, also while it's typed", async () => {
    const { d, dialog } = await picked();
    const picture = () => dialog.querySelector(".picked-pic img")!.getAttribute("src");
    const [from, to] = ["From", "To"].map((l) => within(dialog).getByLabelText(l) as HTMLInputElement);
    expect(picture()).toBe("asset://localhost/preview.jpg");
    fireEvent.focus(from);
    type(from, "130");
    await waitFor(() => expect(picture()).toBe("asset://localhost/at-90000.jpg"));
    fireEvent.blur(from);
    fireEvent.focus(to);
    // Just before the end of the part, which is the first picture left out; the video's own end has none.
    await waitFor(() => expect(picture()).toBe("asset://localhost/at-1324900.jpg"));
    type(to, "200");
    await waitFor(() => expect(picture()).toBe("asset://localhost/at-119900.jpg"));
    // Each letter doesn't make a picture.
    type(to, "2"); type(to, "24"); type(to, "240");
    await waitFor(() => expect(picture()).toBe("asset://localhost/at-159900.jpg"));
    expect(d.projects.picturesAt).toEqual([90_000, 1_324_900, 119_900, 159_900]);
  });

  it("a YouTube video shows YouTube's own small pictures", async () => {
    const frames = { width: 160, height: 90, columns: 5, rows: 5, everyMs: 2_000, sheets: ["https://i.ytimg.com/M0.jpg", "https://i.ytimg.com/M1.jpg"] };
    expect(frameAt(frames, 0)).toEqual({ sheet: frames.sheets[0], column: 0, row: 0 });
    expect(frameAt(frames, 15_000)).toEqual({ sheet: frames.sheets[0], column: 2, row: 1 });
    expect(frameAt(frames, 52_000)).toEqual({ sheet: frames.sheets[1], column: 1, row: 0 });
    expect(frameAt(frames, 900_000)?.sheet).toBe(frames.sheets[1]);
    const { dialog } = await open((d) => { d.projects.frames = frames; });
    fireEvent.click(within(dialog).getByRole("radio", { name: "YouTube" }));
    fireEvent.paste(within(dialog).getByLabelText("YouTube link"), { clipboardData: { getData: () => LINK } });
    const from = await within(dialog).findByLabelText("From");
    fireEvent.focus(from);
    type(from, "15");
    await waitFor(() => expect(dialog.querySelector("[data-sheet]")?.getAttribute("src")).toBe(frames.sheets[0]));
    // One that can't be shown leaves the usual picture.
    fireEvent.error(dialog.querySelector("[data-sheet]")!);
    expect(dialog.querySelector("[data-sheet]")).toBeNull();
    expect(dialog.querySelector(".picked-pic img")!.getAttribute("src")).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hq.jpg");
  });
});

describe("76: the model download", () => {
  it("New project shows its bar and percentage, and Projects says \"Downloading the models, 62%\"", async () => {
    const { d, dialog } = await open((d) => d.speech.none());
    fireEvent.click(await within(dialog).findByRole("button", { name: "Download models" }));
    act(() => d.speech.step(62));
    await waitFor(() => expect(dialog.querySelector(".models-over [data-percent]")!.textContent).toBe("62%"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(status()).toContain("Downloading the models, 62%"));
    act(() => d.speech.step(63));
    expect(status()).toContain("Downloading the models, 63%");
    await act(async () => d.speech.finish());
    expect(status()).not.toContain("Downloading the models");
  });
});

const pilot: Project = { id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null };
const list = async (rows: Project[], setup: (d: ReturnType<typeof desktop>) => void = () => {}) => {
  const d = desktop();
  d.projects.rows = rows;
  setup(d);
  render(<App platform={d.platform} />);
  return d;
};

describe("75: finding the lines", () => {
  it("something moves along the bar while a project is worked on", async () => {
    await list([{ ...pilot, state: "finding", percent: 13 }]);
    const bar = await screen.findByRole("progressbar");
    expect((bar as HTMLProgressElement).value).toBe(13);
    expect(bar.parentElement!.className).toBe("bar-live");
    expect(css).toMatch(/\.bar-live::after\{[^}]*animation:[^;}]*infinite/);
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\.bar-live::after\{[^}]*display:none/);
  });
});

describe("70: voices out of date", () => {
  it("pressing it opens the window that asks, and only that makes them", async () => {
    const d = await list([{ ...pilot, needsVoices: true }]);
    fireEvent.click(await screen.findByRole("button", { name: "Voices out of date, regenerate them" }));
    const ask = screen.getByRole("dialog", { name: "Regenerate the voices" });
    expect(d.projects.madeVoices).toEqual([]);
    fireEvent.click(within(ask).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(d.projects.madeVoices).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Voices out of date, regenerate them" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Regenerate the voices" })).getByRole("button", { name: "Regenerate voices" }));
    await waitFor(() => expect(d.projects.madeVoices).toEqual(["p"]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("138: a missing projects folder", () => {
  const MISSING = "The projects folder E:\\Dubs is missing (connect its disk, or pick another folder in Settings).";
  it("says so instead of \"No projects yet\", and looks again when the app is back in front", async () => {
    const d = await list([pilot], (d) => { d.projects.failList = "@no_folder\u001ffolder\u001fE:\\Dubs"; });
    expect(await screen.findByText(MISSING)).toBeTruthy();
    expect(screen.queryByText("No projects yet")).toBeNull();
    for (const name of ["New project", "Import project"]) expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    d.projects.failList = null;
    fireEvent.focus(window);
    expect(await screen.findByText("Pilot", { selector: "[data-name]" })).toBeTruthy();
    expect(screen.queryByText(MISSING)).toBeNull();
    expect((screen.getByRole("button", { name: "New project" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

/** The Mac test, 25 Dec: once Regenerate voices was pressed, the row had no Stop and it ran to the end. */
describe("DUB-153: Stop while the voices are made again", () => {
  it("the row has the Stop that other work has, and is out of date after", async () => {
    const d = await list([{ ...pilot, needsVoices: true }]);
    fireEvent.click(await screen.findByRole("button", { name: "Voices out of date, regenerate them" }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate voices" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop Pilot" }));
    expect(d.projects.stopped).toEqual(["p"]);
    expect(await screen.findByText("Stopping…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Stop Pilot" }) as HTMLButtonElement).disabled).toBe(true);
    // The app ends the work, and the voices stay as they were.
    d.projects.making!.stop();
    expect(await screen.findByRole("button", { name: "Voices out of date, regenerate them" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop Pilot" })).toBeNull();
    expect(screen.queryByText("Stopping…")).toBeNull();
  });
});

/** Jakub, 25 Dec 23:17: "I dont like that the error appears in the buttons bar. it's not place for that (unless you color
 *  the input too and make the error appear like that everywhere)". */
describe("no error is in New project's buttons bar", () => {
  it("why it couldn't be made is a notification, as no field is to blame, and the dialog stays open", async () => {
    const { d, dialog } = await picked((d) => { d.projects.failCreate = "@disk_full"; });
    fireEvent.click(createButton(dialog));
    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("Failed to create the project");
    expect(error.textContent).toContain("your disk is full");
    expect(dialog.contains(error)).toBe(false);
    expect(d.projects.rows).toEqual([]);
    await waitFor(() => expect(createButton(dialog).disabled).toBe(false));
  });

  it("the stylesheet has no error there", () => expect(css).not.toMatch(/dialog-actions>\.err/));

  it("a long file name leaves room for what's wrong with it", async () => {
    const { d, dialog } = await open();
    d.picker.next = `C:\\${"notes".repeat(20)}.txt`;
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(`“${"notes".repeat(8).slice(0, 39)}…” isn't a video. Use MP4, MOV, MKV, WEBM, AVI, M4V.`);
  });
});

/** Jakub, 25 Dec 23:06, on a wrong YouTube link: "the error should not move the rest of the UI". */
describe("an error in New project moves nothing", () => {
  const over = (dialog: HTMLElement) => {
    const e = within(dialog).getByRole("alert");
    expect([e.classList.contains("err-over"), e.parentElement!.classList.contains("err-under")]).toEqual([true, true]);
  };

  it("the stylesheet: it lies over empty room, two lines at most", () => {
    expect(css).toMatch(/\n\.err-under\{position:relative\}/);
    expect(css).toMatch(/\n\.err-over\{position:absolute;top:100%/);
    expect(css).toMatch(/\n:is\(\.err-over,\.speech \.row>\.err\)\{[^}]*-webkit-line-clamp:2;overflow:hidden/);
  });

  it("a wrong link, and a wrong file before one is picked", async () => {
    const { d, dialog } = await open();
    d.picker.next = "C:\\notes.txt";
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    await within(dialog).findByText(/isn't a video/);
    over(dialog);
    fireEvent.click(within(dialog).getByRole("radio", { name: "YouTube" }));
    type(within(dialog).getByLabelText("YouTube link"), "https://vimeo");
    over(dialog);
  });

  it("a wrong From or To: under them", async () => {
    const { dialog } = await picked();
    const to = within(dialog).getByLabelText("To");
    type(to, "0");
    type(within(dialog).getByLabelText("From"), "100");
    fireEvent.blur(within(dialog).getByLabelText("From"));
    type(to, "42");
    fireEvent.blur(to);
    over(dialog);
    expect(within(dialog).getByRole("alert").parentElement!.contains(to)).toBe(true);
  });

  it("a model download that stopped", async () => {
    const { d, dialog } = await open((d) => d.speech.none());
    fireEvent.click(await within(dialog).findByRole("button", { name: "Download models" }));
    await act(async () => d.speech.fail("@connection_lost"));
    // In the line's own place, which is as high with the bar or an error in it (DUB-177).
    const error = within(dialog).getByRole("alert");
    expect(error.textContent).toBe("Failed to download the models because the connection was lost.");
    expect(error.parentElement!.className).toBe("models-why");
    expect(css).toMatch(/\.models-why\{[^}]*height:20px/);
  });
});

/** DUB-155: Jakub, 25 Dec 23:43, on the window with a video picked. */
describe("DUB-155: New project's layout", () => {
  const change = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: "Change video" });
  const link = async () => {
    const o = await open();
    fireEvent.click(within(o.dialog).getByRole("radio", { name: "YouTube" }));
    const input = within(o.dialog).getByLabelText("YouTube link");
    type(input, LINK);
    fireEvent.keyDown(input, { key: "Enter" });
    await within(o.dialog).findByPlaceholderText("Space Pirates trailer");
    return o;
  };

  it("\"I don't like the red highlight\": no button is edged in red", () => {
    expect(css).not.toContain("data-bad");
    // Only a button that deletes, under the pointer.
    expect(css.split("\n").filter((l) => l.startsWith(".btn") && l.includes("border-color:var(--err)"))).toEqual([".btn.danger:hover{border-color:var(--err)}"]);
  });

  it("\"Replace should go back to the previous screen\": Change video shows the empty area, and picks nothing by itself", async () => {
    const { d, dialog } = await picked();
    type(within(dialog).getByLabelText("Name"), "My dub");
    type(within(dialog).getByLabelText("From"), "100");
    expect(change(dialog).querySelector("[data-icon]")!.getAttribute("data-icon")).toBe("back");
    let asked = 0;
    d.picker.video = async () => { asked++; return null; };
    fireEvent.click(change(dialog));
    expect(within(dialog).getByText("Drop a video here")).toBeTruthy();
    expect(within(dialog).getByRole("radio", { name: "File" }).getAttribute("aria-checked")).toBe("true");
    expect(asked).toBe(0);
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("My dub");
    expect(createButton(dialog).disabled).toBe(true);
  });

  it("the same for a YouTube video: its link is still there to change", async () => {
    const { dialog } = await link();
    expect(change(dialog).querySelector("[data-icon]")!.getAttribute("data-icon")).toBe("back");
    fireEvent.click(change(dialog));
    expect((within(dialog).getByLabelText("YouTube link") as HTMLInputElement).value).toBe(LINK);
  });

  it("a file dropped on a YouTube video takes its place", async () => {
    const { d, dialog } = await link();
    act(() => d.picker.drag({ kind: "drop", paths: ["C:\\cut.mp4"] }));
    await within(dialog).findByPlaceholderText("cut");
    expect(within(dialog).queryByLabelText("Quality")).toBeNull();
  });

  it("\"bring back that video label\", without the title: Video is there in both, File and YouTube only before", async () => {
    const { dialog } = await picked();
    expect(within(dialog).getByText("Video").className).toBe("ilb");
    expect(within(dialog).queryByText("space-pirates-ep4.mkv")).toBeNull();
    expect(within(dialog).queryByRole("radio", { name: "YouTube" })).toBeNull();
  });

  it("\"the video name input changes position\": Name is first in both, and what's under it is as high in both", async () => {
    const { dialog } = await open();
    const name = within(dialog).getByLabelText("Name");
    const first = () => dialog.querySelector(".new")!.firstElementChild!.contains(name);
    expect(first()).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    await within(dialog).findByLabelText("From");
    expect(within(dialog).getByLabelText("Name")).toBe(name);
    expect(first()).toBe(true);
    // Both are under the same label.
    expect(css).toMatch(/\n\.new\{display:grid;grid-template-columns:minmax\(0,1fr\);gap:16px/);
    expect(css).toMatch(/\n\.new-empty>\.drop\{height:174px/);
    expect(css).toMatch(/\n\.picked-pic\{[^}]*height:174px/);
  });

  it("\"quality should be second option\": From and To, then Quality, with room for an error between", async () => {
    const { dialog } = await link();
    const fields = dialog.querySelector(".picked-fields")!;
    expect([...fields.children].map((c) => [...c.querySelectorAll("label")].map((l) => l.textContent))).toEqual([["From", "To"], ["Quality"]]);
    // The error's line is 16 high and 6 under the field.
    expect(css).toMatch(/\n\.picked-fields\{display:flex;flex-direction:column;gap:28px\}/);
  });

  it("\"the change video button is weird in that location\": it's on the picture", async () => {
    const { dialog } = await picked();
    expect(change(dialog).parentElement!.className).toBe("picked-pic");
    expect(css).toMatch(/\n\.picked-pic>\.btn\{position:absolute;[^}]*top:8px;left:8px/);
  });

  it("\"the border can switch to dashed only when hovering over it with a file\"", () => {
    expect(css).toMatch(/\n\.drop\{[^}]*border:1px solid var\(--line\)/);
    expect(css).toMatch(/\n\.drop\[data-over\]\{border-style:dashed/);
    expect(css).not.toMatch(/\.drop[^{}]*\{[^}]*border:1px dashed/);
  });

  it("\"Add revert buttons to every input (from/to/name)\": each puts back its own, and is off until then", async () => {
    const { dialog } = await link();
    const field = (label: string) => within(dialog).getByLabelText(label);
    const revert = (label: string) => within(field(label).closest<HTMLElement>(".fld-mask")!).getByRole("button", { name: "Use default" }) as HTMLButtonElement;
    for (const [label, typed] of [["Name", "My dub"], ["From", "100"], ["To", "200"]] as const) {
      expect(revert(label).disabled, label).toBe(true);
      type(field(label), typed);
      fireEvent.blur(field(label));
      expect(revert(label).disabled, label).toBe(false);
    }
    expect(revert("Quality").disabled).toBe(true);
    fireEvent.click(field("Quality"));
    fireEvent.click(await screen.findByRole("option", { name: "720p" }));
    fireEvent.click(revert("Quality"));
    expect(field("Quality").textContent).toContain("1080p");
    for (const label of ["Name", "From", "To"]) {
      fireEvent.click(revert(label));
      expect((field(label) as HTMLInputElement).value, label).toBe("");
      expect(revert(label).disabled, label).toBe(true);
    }
  });

  it("\"add a splitter between video and lines detection\", in one line with the checkbox", async () => {
    const { dialog } = await open();
    expect(within(dialog).getByRole("checkbox").closest(".new-split")!.parentElement!.className).toBe("new-lines");
    expect(css).toMatch(/\n\.new-split::after\{content:"";flex:1;height:1px;background:var\(--line\)\}/);
  });
});
