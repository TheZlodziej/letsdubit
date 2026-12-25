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
const WRONG = "Paste a link to a YouTube video";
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
  await waitFor(() => expect((within(o.dialog).getByRole("button", { name: "Change video" }) as HTMLButtonElement).disabled).toBe(false));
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
    await within(dialog).findByText("Space Pirates trailer");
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
    expect(alert.textContent).toBe("Can't open that video: Video unavailable");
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
    "a video under a second": ["short.mp4", "short.mp4: It's shorter than 1 second. Pick another video."],
    "only sound": ["song.mp4", "song.mp4: It has only sound, no picture. Pick another video."],
    "one that can't be read": ["unreadable.mp4", "unreadable.mp4: Can't read this video. Pick another video."],
    "not a video": ["notes.txt", "notes.txt isn't a video. Use MP4, MOV, MKV, WEBM, AVI, M4V."],
  };
  const files = (d: ReturnType<typeof desktop>) => {
    const usual = d.projects.preview.bind(d.projects);
    d.projects.preview = async (path) => {
      if (path.endsWith("song.mp4")) throw "It has only sound, no picture";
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
      expect(error.previousElementSibling!.hasAttribute("data-bad")).toBe(true);
      expect(within(dialog).queryByLabelText("From")).toBeNull();
      expect(createButton(dialog).disabled).toBe(true);
    });

    it(`${what}, with a good video picked: that one stays, and the error is under Change video`, async () => {
      const { d, dialog } = await picked(files);
      type(within(dialog).getByLabelText("From"), "100");
      fireEvent.blur(within(dialog).getByLabelText("From"));
      d.picker.next = `C:\\${file}`;
      fireEvent.click(within(dialog).getByRole("button", { name: "Change video" }));
      const error = await within(dialog).findByText(says);
      const change = within(dialog).getByRole("button", { name: "Change video" });
      expect(error.previousElementSibling).toBe(change);
      expect(change.hasAttribute("data-bad")).toBe(true);
      expect(dialog.querySelector("[data-video]")!.textContent).toBe("space-pirates-ep4.mkv");
      expect((within(dialog).getByLabelText("From") as HTMLInputElement).value).toBe("1:00");
      await waitFor(() => expect(createButton(dialog).disabled).toBe(false));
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
    expect((await within(dialog).findByRole("alert")).textContent).toBe("It's shorter than 1 second. Paste another link.");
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
    expect(within(dialog).getByRole("alert").textContent).toBe("To must be at least 1 second after From");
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
  it("New project and Projects say \"Downloading the models, 62%\"", async () => {
    const { d, dialog } = await open((d) => d.speech.none());
    fireEvent.click(await within(dialog).findByRole("button", { name: "Download models" }));
    act(() => d.speech.step(62));
    await waitFor(() => expect(dialog.querySelector(".speech")!.textContent).toContain("Downloading the models, 62%"));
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
    fireEvent.click(await screen.findByRole("button", { name: "Voices out of date: regenerate them" }));
    const ask = screen.getByRole("dialog", { name: "Regenerate the voices" });
    expect(d.projects.madeVoices).toEqual([]);
    fireEvent.click(within(ask).getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(d.projects.madeVoices).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Voices out of date: regenerate them" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Regenerate the voices" })).getByRole("button", { name: "Regenerate voices" }));
    await waitFor(() => expect(d.projects.madeVoices).toEqual(["p"]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("138: a missing projects folder", () => {
  const MISSING = "The projects folder can't be found: E:\\Dubs. Connect its disk, or pick another folder in Settings.";
  it("says so instead of \"No projects yet\", and looks again when the app is back in front", async () => {
    const d = await list([pilot], (d) => { d.projects.failList = MISSING; });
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
    fireEvent.click(await screen.findByRole("button", { name: "Voices out of date: regenerate them" }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate voices" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop Pilot" }));
    expect(d.projects.stopped).toEqual(["p"]);
    expect(await screen.findByText("Stopping…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Stop Pilot" }) as HTMLButtonElement).disabled).toBe(true);
    // The app ends the work, and the voices stay as they were.
    d.projects.making!.stop();
    expect(await screen.findByRole("button", { name: "Voices out of date: regenerate them" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop Pilot" })).toBeNull();
    expect(screen.queryByText("Stopping…")).toBeNull();
  });
});

/** Jakub, 25 Dec 23:17: "I dont like that the error appears in the buttons bar. it's not place for that (unless you color
 *  the input too and make the error appear like that everywhere)". */
describe("no error is in New project's buttons bar", () => {
  it("why it couldn't be made is under the video, and no button is marked: no file is to blame", async () => {
    const { dialog } = await picked((d) => { d.projects.failCreate = "Can't create the project: the disk is full"; });
    fireEvent.click(createButton(dialog));
    const error = await within(dialog).findByText("Can't create the project: the disk is full");
    expect(error.parentElement!.classList.contains("picked")).toBe(true);
    expect(dialog.querySelector("[data-bad]")).toBeNull();
  });

  it("the stylesheet marks the button as it marks a field", () => {
    expect(css).toMatch(/\n\.btn\[data-bad\],\.btn\[data-bad\]:hover\{border-color:var\(--err\)\}/);
    // Download too: after its own edge.
    expect(css.indexOf("\n.btn[data-bad]")).toBeGreaterThan(css.indexOf("\n.btn.pri{"));
    expect(css).not.toMatch(/dialog-actions>\.err/);
  });

  it("a long file name leaves room for what's wrong with it", async () => {
    const { d, dialog } = await open();
    d.picker.next = `C:\\${"notes".repeat(20)}.txt`;
    fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(`${"notes".repeat(8).slice(0, 39)}… isn't a video. Use MP4, MOV, MKV, WEBM, AVI, M4V.`);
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
    // From and To's lies between them and Quality.
    expect(css).toMatch(/\.new-quality\{grid-row:4;align-self:end\}/);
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

  it("a wrong From or To, and what goes wrong once a video is picked", async () => {
    const { d, dialog } = await picked();
    const to = within(dialog).getByLabelText("To");
    type(to, "0");
    type(within(dialog).getByLabelText("From"), "100");
    fireEvent.blur(within(dialog).getByLabelText("From"));
    type(to, "42");
    fireEvent.blur(to);
    over(dialog);
    type(to, "");
    fireEvent.blur(to);
    d.picker.next = "C:\\notes.txt";
    fireEvent.click(within(dialog).getByRole("button", { name: "Change video" }));
    await within(dialog).findByText(/isn't a video/);
    over(dialog);
  });

  it("a model download that stopped", async () => {
    const { d, dialog } = await open((d) => d.speech.none());
    fireEvent.click(await within(dialog).findByRole("button", { name: "Download models" }));
    await act(async () => d.speech.fail("the connection was lost"));
    // Beside its button, which is as high as two lines.
    const error = within(dialog).getByRole("alert");
    expect(error.textContent).toMatch(/^The download stopped: the connection was lost/);
    const button = within(dialog).getByRole("button", { name: "Download models" });
    expect(error.nextElementSibling).toBe(button);
    expect(button.hasAttribute("data-bad")).toBe(true);
  });
});
