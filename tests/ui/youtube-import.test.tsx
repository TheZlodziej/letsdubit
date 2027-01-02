// DUB-16: New project from a YouTube link, keeping only the part between From and To.
// Jakub (14 Dec): "YouTube URL in New project, with start and end marks so only that part downloads".
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { partOf } from "../../client/ui/src/features/projects/NewProjectDialog";
import { desktop } from "./fakes/platform";
import { create } from "./fakes/create";
import { choose, optionsOf } from "./fakes/select";

const LINK = "https://youtu.be/dQw4w9WgXcQ";

async function linkDialog() {
  const d = desktop();
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  const dialog = screen.getByRole("dialog", { name: "New project" });
  fireEvent.click(within(dialog).getByRole("radio", { name: "YouTube" }));
  return { d, dialog };
}
const createButton = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: "Create project" }) as HTMLButtonElement;

function typeTime(field: HTMLElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
}

describe("New project from a YouTube link (DUB-16)", () => {
  it("a pasted link is looked up and shows the video's picture, length and title; Name defaults to the title", async () => {
    const { d, dialog } = await linkDialog();
    expect(createButton(dialog).disabled).toBe(true);
    fireEvent.paste(within(dialog).getByLabelText("YouTube link"), { clipboardData: { getData: () => LINK } });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    expect(d.projects.looked).toEqual([LINK]);
    const box = dialog.querySelector(".picked") as HTMLElement;
    expect(box.querySelector("img")?.getAttribute("src")).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hq.jpg");
    expect(within(box).getByText("3:32")).toBeTruthy();
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).placeholder).toBe("Space Pirates trailer");
    expect((within(dialog).getByLabelText("To") as HTMLInputElement).placeholder).toBe("3:32");
    await create(dialog);
    await waitFor(() => expect(d.projects.linked).toEqual([{
      part: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", lengthMs: 212_000, fromMs: null, toMs: null, maxHeight: 1080 },
      name: "Space Pirates trailer", hints: { characters: null, language: null },
    }]));
  });

  it("\"with start and end marks so only that part downloads\": From and To are passed on, and bad ones are refused", async () => {
    const { d, dialog } = await linkDialog();
    fireEvent.change(within(dialog).getByLabelText("YouTube link"), { target: { value: LINK } });
    fireEvent.keyDown(within(dialog).getByLabelText("YouTube link"), { key: "Enter" });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    typeTime(within(dialog).getByLabelText("From"), "100");
    typeTime(within(dialog).getByLabelText("To"), "30");
    // Too early: it stays and is marked (DUB-149; it once became 1 s after From).
    expect((within(dialog).getByLabelText("To") as HTMLInputElement).value).toBe("0:30");
    expect(within(dialog).getByRole("alert").textContent).toBe("To must be at least 1 second after From.");
    expect(createButton(dialog).disabled).toBe(true);
    typeTime(within(dialog).getByLabelText("To"), "130");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Trailer, middle" } });
    await create(dialog);
    await waitFor(() => expect(d.projects.linked[0]?.part).toEqual({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", lengthMs: 212_000, fromMs: 60_000, toMs: 90_000, maxHeight: 1080 }));
    expect(d.projects.linked[0].name).toBe("Trailer, middle");
  });

  it("a link that isn't a YouTube video, or can't be opened, says why", async () => {
    const { dialog } = await linkDialog();
    fireEvent.change(within(dialog).getByLabelText("YouTube link"), { target: { value: "https://vimeo.com/1" } });
    fireEvent.keyDown(within(dialog).getByLabelText("YouTube link"), { key: "Enter" });
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Failed to look up the video because the link doesn't lead to a YouTube video.");
    fireEvent.change(within(dialog).getByLabelText("YouTube link"), { target: { value: "https://youtu.be/private0000" } });
    fireEvent.keyDown(within(dialog).getByLabelText("YouTube link"), { key: "Enter" });
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Failed to look up the video because the video isn't available on YouTube.");
    expect(createButton(dialog).disabled).toBe(true);
  });

  it("the row says it's downloading, with progress, and can't be edited or deleted until it's done", async () => {
    const { d, dialog } = await linkDialog();
    fireEvent.paste(within(dialog).getByLabelText("YouTube link"), { clipboardData: { getData: () => LINK } });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    await create(dialog);
    const name = await screen.findByText("Space Pirates trailer", { selector: "[data-name]" });
    act(() => void d.projects.update("p1", { percent: 37 }));
    const r = name.closest(".tr") as HTMLElement;
    expect(within(r).getByText("Downloading from YouTube…")).toBeTruthy();
    expect((within(r).getByRole("progressbar", { name: "Downloading from YouTube…" }) as HTMLProgressElement).value).toBe(37);
    expect(within(r).queryByRole("button", { name: /^Edit/ })).toBeNull();
    expect((within(r).getByRole("button", { name: /^Delete/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(r.querySelector(".thumb-spin")).toBeTruthy();
  });

  it("From and To: empty is the start and the end; the part stays inside the video and lasts at least 1 s", () => {
    expect(partOf(null, null, 60_000)).toEqual({ fromMs: null, toMs: null });
    expect(partOf(10_000, null, 60_000)).toEqual({ fromMs: 10_000, toMs: null });
    expect(partOf(null, 60_000, 60_000)).toEqual({ fromMs: null, toMs: null });
    expect(partOf(60_000, null, 60_000)).toBe("From is past the end of the video.");
    expect(partOf(null, 61_000, 60_000)).toBe("To is past the end of the video.");
  });
});

describe("YouTube import feedback (Jakub, 15 Dec)", () => {
  it("\"Youtube link -> YouTube\" and \"the icon should be youtube icon instead of link\"", async () => {
    const { dialog } = await linkDialog();
    expect(within(dialog).getAllByRole("radio").map((r) => r.textContent)).toEqual(["File", "YouTube"]);
    const box = dialog.querySelector(".yt-box") as HTMLElement;
    const icon = box.querySelector(":scope > svg")!;
    expect(icon.getAttribute("data-icon")).toBe("youtube");
  });
});

describe("YouTube panel, round 2 (Jakub, 15 Dec)", () => {
  const css = () => readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

  it("\"The dotted area suggests that you want me to drop a video\": the YouTube panel has no dotted border and takes no drop", async () => {
    const { dialog } = await linkDialog();
    const box = dialog.querySelector(".yt-box")!;
    fireEvent.dragOver(box);
    expect(box.hasAttribute("data-over")).toBe(false);
    expect(css()).toMatch(/\n\.drop\{[^}]*border:1px solid var\(--line\)/);
  });

  it("\"press Paste\": the button takes the link from the clipboard and looks it up", async () => {
    const { d, dialog } = await linkDialog();
    d.clipboard.text = "https://youtu.be/dQw4w9WgXcQ";
    fireEvent.click(within(dialog).getByRole("button", { name: "Paste" }));
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    expect(d.projects.looked).toEqual(["https://youtu.be/dQw4w9WgXcQ"]);
  });

  it("Paste with nothing useful on the clipboard says what to do", async () => {
    const { d, dialog } = await linkDialog();
    d.clipboard.text = "";
    fireEvent.click(within(dialog).getByRole("button", { name: "Paste" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("The clipboard is empty. Copy a YouTube link first, or press Ctrl+V.");
    d.clipboard.text = "hello";
    fireEvent.click(within(dialog).getByRole("button", { name: "Paste" }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe("That isn't a YouTube link. Copy the video's link from YouTube, then try again."));
  });

  // Jakub, 2 Jan: "Yes test to cmd+V (all of the shortcut should use proper one, the same one in settings)".
  it("on a Mac it says ⌘V, and ⌘V works anywhere in the dialog though its web view says no paste", async () => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
    try {
      const { d, dialog } = await linkDialog();
      d.clipboard.text = "";
      fireEvent.click(within(dialog).getByRole("button", { name: "Paste" }));
      expect((await within(dialog).findByRole("alert")).textContent).toBe("The clipboard is empty. Copy a YouTube link first, or press ⌘V.");
      d.clipboard.text = "https://youtu.be/dQw4w9WgXcQ";
      // In the Name box ⌘V is the box's own.
      expect(fireEvent.keyDown(within(dialog).getByLabelText("Name"), { key: "v", metaKey: true })).toBe(true);
      fireEvent.click(within(dialog).getByRole("radio", { name: "File" }));
      (document.activeElement as HTMLElement | null)?.blur();
      expect(fireEvent.keyDown(document.body, { key: "v", metaKey: true })).toBe(false);
      await within(dialog).findByPlaceholderText("Space Pirates trailer");
      expect(d.projects.looked).toEqual(["https://youtu.be/dQw4w9WgXcQ"]);
    } finally { delete (navigator as { platform?: string }).platform; }
  });

  it("\"or just Ctrl+V without pressing on an input\": pasting anywhere in the dialog works, even from the File tab", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.paste(document.body, { clipboardData: { getData: () => "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    // Text pasted into the Name box stays there.
    fireEvent.paste(within(dialog).getByLabelText("Name"), { clipboardData: { getData: () => "https://youtu.be/other000000" } });
    expect(d.projects.looked).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Change video" }));
    expect(within(dialog).getByRole("radio", { name: "YouTube" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("YouTube tools (Jakub, 15 Dec)", () => {
  it("\"The tool was supposed to be installed automatically\": dev and build fetch yt-dlp, Deno and FFmpeg first", () => {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, "../../client/desktop/package.json"), "utf8"));
    expect(pkg.scripts.predev).toMatch(/sidecars\.mjs/);
    expect(pkg.scripts.build).toMatch(/sidecars\.mjs.*tauri build --config src-tauri\/tauri\.sidecars\.json/);
  });
});

describe("From and To (Jakub, 15 Dec afternoon)", () => {
  it("\"make putting incorrect time format impossible\": only digits go in, filled like a timer, and the time is kept inside the video", async () => {
    const { dialog } = await linkDialog();
    fireEvent.paste(within(dialog).getByLabelText("YouTube link"), { clipboardData: { getData: () => LINK } });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    const from = within(dialog).getByLabelText("From") as HTMLInputElement;
    const to = within(dialog).getByLabelText("To") as HTMLInputElement;
    fireEvent.change(from, { target: { value: "1a:3x0" } });
    expect(from.value).toBe("1:30");
    expect(from.inputMode).toBe("numeric");
    typeTime(from, "190");
    expect(from.value).toBe("2:30");
    typeTime(to, "9999");
    expect(to.value).toBe("3:32"); // the video's end (212 s)
    typeTime(from, "5959");
    expect(from.value).toBe("3:31"); // 1 s before To
    expect(within(dialog).queryByRole("alert")).toBeNull();
    await waitFor(() => expect(createButton(dialog).disabled).toBe(false));
  });
});

describe("Quality (Jakub, 16 Dec)", () => {
  it("\"YouTube import should allow quality selection\": the video's heights, 1080p picked at first, the pick is downloaded", async () => {
    const { d, dialog } = await linkDialog();
    fireEvent.paste(within(dialog).getByLabelText("YouTube link"), { clipboardData: { getData: () => LINK } });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    const q = within(dialog).getByLabelText("Quality") as HTMLButtonElement;
    expect(optionsOf(q)).toEqual(["2160p (big download)", "1080p", "720p", "480p", "360p"]);
    expect(q.value).toBe("1080");
    await choose(q, "480");
    await create(dialog);
    await waitFor(() => expect(d.projects.linked).toHaveLength(1));
    expect(d.projects.linked[0].part.maxHeight).toBe(480);
  });
});

describe("YouTube panel, round 3 (Jakub, 16 Dec)", () => {
  it("\"The description should not exist\", \"Lookup video seems useless\" (paste or Enter looks it up), \"The background should be the same color\"", async () => {
    const { dialog } = await linkDialog();
    const box = dialog.querySelector(".yt-box") as HTMLElement;
    expect(box.textContent).not.toMatch(/Copy the video/);
    expect(within(dialog).queryByRole("button", { name: "Look up" })).toBeNull();
    expect(readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8")).not.toMatch(/\.yt-box\{/);
  });

  it("\"CHoose video button in new project dialog should be called Select from files\"", async () => {
    const { dialog } = await linkDialog();
    fireEvent.click(within(dialog).getByRole("radio", { name: "File" }));
    expect(within(dialog).getByRole("button", { name: "Select from files" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Choose video" })).toBeNull();
  });
});

describe("YouTube panel, round 4 (Jakub, 16 Dec)", () => {
  const rule = (sel: string) => readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8").split("\n").find((l) => l.startsWith(`${sel}{`))!;

  it("\"for youtube input use the same style as the file except make the border not dashed\"", async () => {
    // Neither is dashed since 26 Dec: only the file area, while a file is held over it.
    expect(rule(".drop")).toMatch(/border:1px solid var\(--line\)/);
    expect(rule(".drop[data-over]")).toMatch(/border-style:dashed/);
    const { dialog } = await linkDialog();
    const box = dialog.querySelector(".yt-box") as HTMLElement;
    // Icon, then the words, then the link field: as the file area has icon, words, button.
    expect(box.className).toBe("drop yt-box");
    expect([...box.children].map((c) => c.tagName)).toEqual(["svg", "SPAN", "DIV"]);
  });

  it("\"change link\" should be \"Change video\"", async () => {
    const { dialog } = await linkDialog();
    fireEvent.change(within(dialog).getByLabelText("YouTube link"), { target: { value: LINK } });
    fireEvent.keyDown(within(dialog).getByLabelText("YouTube link"), { key: "Enter" });
    await within(dialog).findByPlaceholderText("Space Pirates trailer");
    expect(within(dialog).getByRole("button", { name: "Change video" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Change link" })).toBeNull();
  });
});
