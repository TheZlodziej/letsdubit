// DUB-105. Jakub, 24 Dec: "when you exit settings (the microphone test tab) it should also stop using your microphone".
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeMic, FakeTakes } from "./fakes/platform";
import { openSection, openSettings } from "./fakes/settings";
import { startSolo } from "./fakes/play";

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const inUse = (mic: FakeMic) => mic.level !== null;
const link = (name: string) => fireEvent.click(screen.getByRole("link", { name }));

describe("The microphone in Settings (DUB-105)", () => {
  it("is on only while Audio is shown, and goes with Hear myself and a test recording", async () => {
    const mic = new FakeMic();
    render(<App platform={{ ...desktop().platform, mic }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    await screen.findByRole("navigation", { name: "Settings sections" });
    expect(mic.opened).toEqual([]);

    await openSection("Audio");
    await waitFor(() => expect(inUse(mic)).toBe(true));
    fireEvent.click(await screen.findByRole("switch", { name: "Hear myself" }));
    expect(mic.monitoring).toBe(true);
    await openSection("Appearance");
    expect([inUse(mic), mic.monitoring]).toEqual([false, false]);

    await openSection("Audio");
    await waitFor(() => expect(inUse(mic)).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Record" }));
    expect(mic.recording).toBe(true);
    link("Projects");
    await screen.findByRole("heading", { name: "Projects" });
    expect([inUse(mic), mic.recording]).toEqual([false, false]);
  });

  it("is on while a search shows Audio", async () => {
    const mic = new FakeMic();
    render(<App platform={{ ...desktop().platform, mic }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const search = await screen.findByLabelText("Search settings");
    fireEvent.change(search, { target: { value: "Input level" } });
    await waitFor(() => expect(inUse(mic)).toBe(true));
    fireEvent.change(search, { target: { value: "Theme" } });
    expect(inUse(mic)).toBe(false);
  });

  it("is on in setup only at the Audio step", async () => {
    const mic = new FakeMic();
    render(<App platform={{ ...desktop(null).platform, mic }} />);
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Jakub" } });
    expect(mic.opened).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(inUse(mic)).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(inUse(mic)).toBe(false);
  });

  it("is on in the lobby after Settings, whichever section was open", async () => {
    const mic = new FakeMic();
    render(<App platform={{ ...desktop().platform, takes: new FakeTakes(), mic }} />);
    await startSolo();
    await waitFor(() => expect(inUse(mic)).toBe(true));
    for (const section of ["Profile", "Audio"] as const) {
      await openSettings(section);
      await waitFor(() => expect(inUse(mic)).toBe(section === "Audio"));
      fireEvent.click(screen.getByRole("button", { name: /^Back/ }));
      await screen.findByLabelText("Project");
      await act(async () => {});
      expect(inUse(mic)).toBe(true);
    }
  });
});
