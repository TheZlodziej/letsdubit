// DUB-13: Export (canvas H6): what to include, the mix, where, and the folder it makes.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ExportScreen } from "./fakes/exportScreen";
import { size } from "../../client/ui/src/features/projects/format";
import { App } from "../../client/ui/src/App";
import { desktop, FakeExport, FakeMic, FakePicker, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";
import { hostParty, startSolo } from "./fakes/play";

const MB = 1024 * 1024;

function open() {
  const exporter = new FakeExport();
  const picker = new FakePicker();
  render(<ExportScreen project="a" exporter={exporter} picker={picker} />);
  return { exporter, picker };
}
const files = () => screen.getByLabelText("Files").textContent ?? "";
const box = (name: string) => screen.getByRole("checkbox", { name: new RegExp(`^${name}`) }) as HTMLInputElement;

describe("Export (DUB-13)", () => {
  it("sizes read like the canvas", () => {
    expect(size(812 * MB)).toBe("812 MB");
    expect(size(28 * 1024)).toBe("28 KB");
    expect(size(1.2 * 1024 * MB)).toBe("1.2 GB");
    expect(size(5.5 * MB)).toBe("5.5 MB");
    expect(size(300)).toBe("300 B");
  });

  // Jakub, 26 Dec: "make only the dubbed video default and the rest optional (the user has to check it)" (DUB-184).
  it("includes only the dubbed video at first", async () => {
    const { exporter } = open();
    await screen.findByText("1.2 GB");
    expect(box("Dubbed video").checked).toBe(true);
    for (const n of ["Subtitles", "Voice lines", "Original video"]) expect(box(n).checked).toBe(false);
    expect(screen.getByText("812 MB", { selector: ".files-total" })).toBeTruthy();
    expect(files()).toContain("Space Pirates (dubbed).mp4");
    for (const s of ["original/", "subtitles/", "voices/"]) expect(files()).not.toContain(s);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(exporter.runs[0].options).toMatchObject({ video: true, subtitles: false, voices: false, original: false });
  });

  it("shows the folder it will make, with everything ticked", async () => {
    open();
    await screen.findByText("1.2 GB");
    for (const n of ["Subtitles", "Voice lines", "Original video"]) fireEvent.click(box(n));
    expect(screen.getByText("812 MB")).toBeTruthy();
    expect(screen.getByText("1.2 GB")).toBeTruthy();
    expect(screen.getByText("−15 dB")).toBeTruthy();
    expect((screen.getByLabelText("Export folder") as HTMLInputElement).value).toBe("C:\\Users\\Jakub\\Videos\\Let's dub it!");
    const f = files();
    for (const s of ["Space Pirates 2026-12-16/", "Space Pirates (dubbed).mp4", "original/", "Space Pirates.mp4", "subtitles/", "dubbed.srt", "dubbed.vtt", "voices/", "Vela, Ola/", "Bolt, Jakub/", "letsdubit.json"])
      expect(f).toContain(s);
    expect(screen.getByText("2 lines have no take, so they keep the original voice.")).toBeTruthy();
    expect(screen.getByText("2.1 GB")).toBeTruthy();
  });

  it("adds what is ticked to the files and the total, and leaves it out again", async () => {
    open();
    await screen.findByText("1.2 GB");
    fireEvent.click(box("Original video"));
    expect(files()).toContain("original/");
    expect(files()).not.toContain("voices/");
    expect(screen.queryByText("812 MB", { selector: ".files-total" })).toBeNull();
    fireEvent.click(box("Original video"));
    expect(files()).not.toContain("original/");
    expect(screen.getByText("812 MB", { selector: ".files-total" })).toBeTruthy();
  });

  it("can't export with nothing included", async () => {
    open();
    await waitFor(() => expect(box("Dubbed video").checked).toBe(true));
    fireEvent.click(box("Dubbed video"));
    const b = screen.getByRole("button", { name: "Export" }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe("Include something first.");
  });

  // Jakub, 17 Dec 12:58: "There is still no option to remove original audio completely in the dubbed parts."
  it("Mute takes the original voices away completely under the takes", async () => {
    const { exporter } = open();
    await screen.findByText("1.2 GB");
    // Jakub, 18 Dec 03:56: no Mute box; the slider's end mutes (DUB-37), the left one since 25 Dec, as in Record (DUB-136).
    const slider = screen.getByLabelText("Original voices") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: slider.max } });
    expect(screen.getByText("0 dB")).toBeTruthy();
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.getByText("Muted")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(exporter.runs[0].options).toMatchObject({ muteOriginal: true });
  });

  it("exports with the mix and folder chosen, shows progress, then where it went", async () => {
    const { exporter } = open();
    await screen.findByText("1.2 GB");
    fireEvent.click(box("Voice lines"));
    fireEvent.click(box("Original video"));
    expect(screen.getByText("−15 dB")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Original voices"), { target: { value: "21" } });
    expect(screen.getByText("−20 dB")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change the export folder" }));
    await waitFor(() => expect((screen.getByLabelText("Export folder") as HTMLInputElement).value).toBe("D:\\Dubbing"));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(exporter.runs).toEqual([{ project: "a", options: { muted: [], video: true, subtitles: false, voices: true, original: true, duckDb: 20, muteOriginal: false, folder: "D:\\Dubbing" } }]);
    act(() => exporter.progress!(40));
    expect((screen.getByRole("progressbar", { name: "Exporting" }) as HTMLProgressElement).value).toBe(40);
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    expect(screen.getByRole("status").textContent).toContain("Saved to D:\\Dubbing\\Space Pirates 2026-12-16");
    // Changed by Jakub, 17 Dec 22:50: "No back to lobby button for the host. If a user presses it before exporting warn him. * Show in folder btuton shouldnt exist. Instead do clickable directory that will do the same * Split different notifications with pipes (|)".
    expect(screen.queryByRole("button", { name: "Show in folder" })).toBeNull();
    fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "D:\\Dubbing\\Space Pirates 2026-12-16" }));
    expect(exporter.shown).toEqual(["D:\\Dubbing\\Space Pirates 2026-12-16"]);
  });

  // Jakub, 17 Dec 22:50: "No back to lobby button for the host. If a user presses it before exporting warn him. * Show in folder btuton shouldnt exist. Instead do clickable directory that will do the same * Split different notifications with pipes (|)".
  it("notices in the status bar each have their own frame, what needs you first", async () => {
    const exporter = new FakeExport();
    render(<ExportScreen project="a" exporter={exporter} sharing arrived />);
    await screen.findByText("1.2 GB");
    const status = () => screen.getByRole("status");
    expect(status().textContent).toBe("2 lines have no take, so they keep the original voice.");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    expect([...status().querySelectorAll(".message")].map((m) => m.textContent)).toEqual(["2 lines have no take, so they keep the original voice.", "Saved to D:\\Dubbing\\Space Pirates 2026-12-16", "Successfully sent to the players."]);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\n\.message\{[^}]*border:1px solid var\(--line\)/);
  });

  // Jakub, 17 Dec 22:14: "Ask if user wants to export again if he already did and that it's gonna override the previous export".
  it("exporting again asks first, then replaces the last export", async () => {
    const { exporter } = open();
    await screen.findByText("1.2 GB");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(exporter.runs[0].options.replace).toBeUndefined();
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    const ask = await screen.findByRole("alertdialog", { name: "Export again?" });
    expect(ask.textContent).toContain("This replaces the previous export.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(exporter.runs).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Export again" }));
    await waitFor(() => expect(exporter.runs).toHaveLength(2));
    expect(exporter.runs[1].options.replace).toBe("D:\\Dubbing\\Space Pirates 2026-12-16");
  });

  // Jakub, 17 Dec 23:54: "when re-exported the video the preview stopped working". The same file name again would
  // play what the webview kept of the last one.
  it("after exporting again the preview loads the new video, not the old one", async () => {
    const { exporter } = open();
    exporter.previewOf = "asset://D/Space Pirates (dubbed).mp4";
    await screen.findByText("1.2 GB");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    const first = (await screen.findByLabelText("Dubbed video", { selector: "video" })).getAttribute("src");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Export again" }));
    await waitFor(() => expect(exporter.runs).toHaveLength(2));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    const second = (await screen.findByLabelText("Dubbed video", { selector: "video" })).getAttribute("src");
    expect(second).toContain("asset://D/Space Pirates (dubbed).mp4");
    expect(second).not.toBe(first);
  });

  it("says what went wrong when the export fails", async () => {
    const { exporter } = open();
    await screen.findByText("1.2 GB");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.fail!(new Error("@disk_full")));
    expect(screen.getByRole("alert").textContent).toContain("your disk is full");
    expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("End recording opens Export for the party's project", async () => {
    const d = hostingDesktop(JAKUB, "online");
    const exporter = new FakeExport();
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
    render(<App platform={{ ...d.platform, exporter }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [], recording: true, cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 0 }] }));
    fireEvent.click(await screen.findByRole("link", { name: "Record" }));
    fireEvent.click(await screen.findByRole("button", { name: "End recording" }));
    // The line has no take yet, so it asks first (Jakub, 18 Dec 03:56, DUB-37).
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "End recording?" })).getByRole("button", { name: "End recording" }));
    await waitFor(() => expect(box("Dubbed video").checked).toBe(true));
    expect(screen.getByRole("link", { name: "Result" }).getAttribute("aria-current")).toBe("page");
    // Jakub, 17 Dec 21:26: "When the host started new game the player's screen should also go to new game (or make everyone join back lobby first before you can start next one) * Players do not see download button * Host (desktop) should also see video preview if this doesnt happen yet * Cannot start another game in the same lobby (the button is blocked, it still shows old lobby state)".
    // Ending ends recording for everyone, so the next game can start; Export stays open.
    await waitFor(() => expect(d.host.recordingEnds).toBe(1));
    expect(box("Dubbed video").checked).toBe(true);
    // Jakub, 17 Dec 22:50: "No back to lobby button for the host. If a user presses it before exporting warn him. * Show in folder btuton shouldnt exist. Instead do clickable directory that will do the same * Split different notifications with pipes (|)".
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    const ask = await screen.findByRole("alertdialog", { name: "Back to the lobby?" });
    expect(ask.textContent).toContain("This game isn't exported yet.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("link", { name: "Result" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(screen.getByRole("link", { name: "Lobby" }).getAttribute("aria-current")).toBe("page"));
  });

  // Jakub, 17 Dec 22:14: "The host should see the final thing on the left and right side export settings and files structure."
  it("the video is on the left; the settings and the files are on the right", async () => {
    const { exporter } = open();
    exporter.previewOf = "asset://export/dubbed.mp4";
    await screen.findByText("1.2 GB");
    const side = document.querySelector("aside.export-side") as HTMLElement;
    for (const label of ["Include", "Mix", "Destination", "Files"]) expect(within(side).getByText(label)).toBeTruthy();
    expect(within(side).getByLabelText("Export folder")).toBeTruthy();
    expect(within(side).getByLabelText("Files")).toBeTruthy();
    const stage = document.querySelector("main.export-stage") as HTMLElement;
    expect(stage.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    await waitFor(() => expect(stage.querySelector("video")?.getAttribute("src")).toMatch(/^asset:\/\/export\/dubbed.mp4\?v=/));
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.export-stage\{[^}]*background:#000/);
  });

  it("after exporting, the host watches the dubbed video right there", async () => {
    const { exporter } = open();
    exporter.previewOf = "asset://export/dubbed.mp4";
    await screen.findByText("1.2 GB");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await act(async () => exporter.finish!("D:\\Dubbing\\Space Pirates 2026-12-16"));
    const video = await screen.findByLabelText("Dubbed video", { selector: "video" });
    expect(video.tagName).toBe("VIDEO");
    expect(video.getAttribute("src")).toMatch(/^asset:\/\/export\/dubbed.mp4\?v=/); // a new address each export (DUB-33)
    expect(exporter.previewed).toEqual(["D:\\Dubbing\\Space Pirates 2026-12-16"]);
  });

  // Jakub, 17 Dec 22:24: a fresh start every game; only rejoining a running round brings takes back.
  it("each game in a party starts clean: the takes from the last one are cleared, without asking", async () => {
    const d = hostingDesktop(JAKUB, "online");
    const takes = new FakeTakes();
    d.projects.rows = [{ id: "a", name: "Space Pirates", lengthMs: 600_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
    takes.lines.a = [{ id: "1", startMs: 0, endMs: 1000 }];
    takes.seed("a", "1", "kept", 0);
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter: new FakeExport() }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [] });
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
    act(() => d.host.emit({ status: "open", code: "KXR-428", players: [],
      cast: [{ id: "v", part: { kind: "host" }, clips: { sent: 0, failed: 0, total: 1 }, kept: 1 }] }));
    const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await waitFor(() => expect(d.host.recordingStarts).toBe(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(takes.calls).toContain("start");
  });

  it("dubbing alone, Finish opens Export for that project", async () => {
    const d = desktop();
    const takes = new FakeTakes();
    const exporter = new FakeExport();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 1_000, endMs: 2_000, text: "Hold" }] };
    takes.lines.p = [{ id: "a", startMs: 1_000, endMs: 2_000 }];
    takes.seed("p", "a", "kept", 1_000);
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic(), exporter }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "p");
    const dub = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(dub.disabled).toBe(false));
    fireEvent.click(dub);
    // Every game starts clean now (Jakub, 17 Dec 22:24): no Start over or Continue, so the kept take is gone and
    // Finish early is the way out.
    const finish = await screen.findByRole("button", { name: /^Finish early/ }) as HTMLButtonElement;
    await waitFor(() => expect(finish.disabled).toBe(false));
    fireEvent.click(finish);
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Finish early?" })).getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(box("Dubbed video").checked).toBe(true));
  });
});
