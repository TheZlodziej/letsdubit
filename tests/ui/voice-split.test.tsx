// DUB-56/57: Export has no Mix and no level slider once the original voices are split from the music.
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ExportScreen } from "../../client/ui/src/features/export/ExportScreen";
import { SpeechModel } from "../../client/ui/src/features/speech/SpeechModel";
import { stepName } from "../../client/ui/src/features/speech/steps";
import { FakeExport, FakePicker, FakeSpeech } from "./fakes/platform";

function open(change?: (e: FakeExport) => void) {
  const exporter = new FakeExport();
  change?.(exporter);
  render(<ExportScreen project="a" exporter={exporter} picker={new FakePicker()} />);
  return exporter;
}

describe("Export has no Mix once the voices are split (DUB-57)", () => {
  // Jakub, 20 Dec 23:11: "just remvoe this"; 21 Dec 00:04: "But why? I asked you to remove this."
  it("shows no Mix heading, no character rows and no Mute, and mutes nobody", async () => {
    const exporter = open((e) => { e.infoOf.split = true; e.infoOf.characters[0]!.muted = true; });
    await screen.findByText("Destination");
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" }).hasAttribute("disabled")).toBe(false));
    expect(screen.queryByText("Mix")).toBeNull();
    expect(screen.queryByText("Vela")).toBeNull();
    expect(screen.queryByText("Original voices")).toBeNull();
    expect(screen.queryByRole("button", { name: "Mute" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unmute" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exporter.runs.length).toBe(1));
    expect(exporter.runs[0]!.options.muted).toEqual([]);
  });

  it("keeps Mix with its level slider, and no character rows, without the voice split files", async () => {
    open();
    expect(await screen.findByLabelText("Original voices")).toBeTruthy();
    expect(screen.getByText("Mix")).toBeTruthy();
    expect(screen.queryByText("Vela")).toBeNull();
  });
});

describe("Voice split on Export (DUB-56)", () => {
  it("has no level slider once the voices are split from the music: nothing is turned down", async () => {
    open((e) => { e.infoOf.split = true; });
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" }).hasAttribute("disabled")).toBe(false));
    expect(screen.queryByLabelText("Original voices")).toBeNull();
  });

  it("keeps the level slider while the voice split models aren't downloaded", async () => {
    open();
    expect(await screen.findByLabelText("Original voices")).toBeTruthy();
    expect(screen.queryByText("Vela")).toBeNull();
    expect(screen.getByText("−15 dB")).toBeTruthy();
  });

  it("the first export of a project says it is splitting the voices from the music", async () => {
    const exporter = open((e) => { e.infoOf.split = true; });
    await waitFor(() => expect(screen.getByRole("button", { name: "Export" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exporter.progress).toBeTruthy());
    exporter.step!("split", 40);
    expect((await screen.findAllByText("Splitting voices from music 40%")).length).toBeGreaterThan(0);
    // Jakub, 21 Dec 00:24: what the split left of a dubbed voice in the music is taken out before mixing.
    exporter.step!("clean", 30);
    expect((await screen.findAllByText("Taking what is left of the dubbed voices out of the music 30%")).length).toBeGreaterThan(0);
    exporter.progress!(10);
    expect((await screen.findAllByText("Exporting 10%")).length).toBeGreaterThan(0);
  });

  it("says on Export where to get the voice split files while they aren't here", async () => {
    open();
    await screen.findByLabelText("Original voices");
    expect(screen.getByText(/Download the models in Settings/)).toBeTruthy();
  });

  // Jakub, 20 Dec 17:55: "The settings tab looks terrible. Yes it is showing that i need to download something but
  // the model is not show, there is no option to remove it, the progress went to current lines-recognition model."
  // Since 18:12 the two models download and are removed together, on one row.
  it("Settings shows the voice split model by name, with what it's for", async () => {
    render(<SpeechModel speech={new FakeSpeech()} list />);
    const row = (await screen.findByText("UVR MDX-Net")).closest(".model") as HTMLElement;
    expect(within(row).getByText("Tells the voices from the music and the effects.")).toBeTruthy();
    expect(screen.getByText("MossFormer2")).toBeTruthy();
  });

  it("the download's progress is on the models' own row and nowhere else, and they can be removed after asking", async () => {
    const speech = new FakeSpeech();
    speech.none();
    render(<SpeechModel speech={speech} list />);
    fireEvent.click(await screen.findByRole("button", { name: "Download models" }));
    await waitFor(() => expect(speech.running()).toBeTruthy());
    act(() => speech.step(30));
    const bars = screen.getAllByRole("progressbar", { name: "Downloading the models" }) as HTMLProgressElement[];
    expect(bars.map((b) => b.value)).toEqual([30]);
    expect(bars[0]!.closest(".model")!.getAttribute("data-model")).toBe("models");
    await act(async () => speech.finish());
    fireEvent.click(await screen.findByRole("button", { name: "Remove models" }));
    const ask = screen.getByRole("alertdialog", { name: "Remove the models?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Remove models" }));
    await waitFor(() => expect(speech.removed).toBe(1));
    expect(await screen.findByRole("button", { name: "Download models" })).toBeTruthy();
  });

  // Jakub, 20 Dec 17:55: "It should also be required to download it and it shouldn't be optional (as well as lines
  // recognition) when first creating project/opening an app."
  it("a project can't be made until the models are here, and New project downloads what's left", async () => {
    const speech = new FakeSpeech();
    speech.none();
    // The lines model is here from before; only the voice split is missing.
    speech.left = 262_200_482;
    let ready = false;
    render(<SpeechModel speech={speech} onReady={() => { ready = true; }} />);
    expect(await screen.findByText("Finding the lines and splitting the voices needs the models (262 MB).")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download models" }));
    await waitFor(() => expect(speech.downloads).toBe(1));
    await act(async () => speech.finish());
    await waitFor(() => expect(ready).toBe(true));
  });

  // Jakub, 20 Dec 17:36: "Can we not split them on project creation".
  it("a new project says it is splitting and saving the voices, in Export's words", () => {
    expect(stepName("split")).toBe("Splitting voices from music…");
    expect(stepName("takes")).toBe("Saving each voice…");
  });
});
