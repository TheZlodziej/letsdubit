// Regression tests for mistakes Jakub pointed out (one per mistake, named after what he saw).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { browserMic } from "../../client/ui/src/adapters/browser";

const appCss = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");

/** Each rule as [selector, body], in file order. */
function rules(css: string): [string, string][] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
}

describe("primary buttons are blue, not grey (DUB-5)", () => {
  it("a .pri background comes after every .btn background, so it wins", () => {
    const list = rules(appCss);
    const lastBtn = list.map(([s, b], i) => (s === ".btn" && /background/.test(b) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    const lastPri = list.map(([s, b], i) => (s === ".pri" && /background:var\(--primary\)/.test(b) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    expect(lastBtn).toBeGreaterThan(-1);
    expect(lastPri).toBeGreaterThan(lastBtn);
  });
});

describe("empty lists are centred and greyed out (DUB-15)", () => {
  it(".empty centres its text and lowers its opacity", () => {
    const body = rules(appCss).filter(([s]) => s === ".empty").map(([, b]) => b).join(";");
    expect(body).toMatch(/align-items:center/);
    expect(body).toMatch(/text-align:center/);
    expect(body).toMatch(/opacity:\s*0?\.\d+/);
  });
});

describe("the web app's mic meter moves (DUB-15)", () => {
  it("resumes audio that the browser started suspended, now and on the first click", async () => {
    const resumes: number[] = [];
    class FakeAudio {
      state = "suspended";
      resume() { resumes.push(1); return Promise.resolve(); }
      close() { return Promise.resolve(); }
      createAnalyser() { return { fftSize: 0, getFloatTimeDomainData: (b: Float32Array) => b.fill(0.1) }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    const track = { stop() {} };
    Object.assign(globalThis, { AudioContext: FakeAudio });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [track] }), enumerateDevices: async () => [] },
    });
    const levels: number[] = [];
    const mic = browserMic();
    expect(await mic.open(null, (l) => levels.push(l))).toBe("allowed");
    expect(resumes.length).toBe(1);
    window.dispatchEvent(new Event("pointerdown"));
    expect(resumes.length).toBe(2);
    expect(levels[0]).toBeGreaterThan(0);
    mic.close();
    window.dispatchEvent(new Event("pointerdown"));
    expect(resumes.length).toBe(2);
  });
});

import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { PlayerLobby } from "../../client/ui/src/features/player";

describe("connection problems show at the bottom, not the top (DUB-15)", () => {
  const mic = { state: "allowed" as const, devices: [], device: null, choose: () => {}, level: 0 };
  const base = { status: "joined" as const, error: null, ended: null, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [] };

  it.each([
    [{ ...base, hostAway: true }, "Jakub lost connection. Waiting for them to come back."],
    [{ ...base, hostAway: false, status: "reconnecting" as const }, "Connection lost. Reconnecting…"],
  ])("puts the message in the footer's status area", (view, text) => {
    render(createElement(PlayerLobby, { view, mic, onAgain: () => {} }));
    const msg = screen.getByText(text);
    expect(msg.closest("footer")).toBeTruthy();
    expect(screen.queryByText("Waiting for Jakub to start")).toBeNull();
  });
});

import { act, fireEvent, waitFor } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer } from "./fakes/platform";

describe("microphone preview: record and play back, or hear yourself live (DUB-15)", () => {
  it.each([
    ["browser Join a party", () => { const b = browser("KXR-428"); render(createElement(App, { platform: b.platform })); return b.mic; }],
    ["desktop Settings", () => {
      const d = desktopPlayer();
      render(createElement(App, { platform: d.platform }));
      void screen.findByRole("link", { name: "Settings" }).then((l) => fireEvent.click(l));
      return d.mic;
    }],
  ])("%s", async (_where, open) => {
    const mic = open();
    fireEvent.click(await screen.findByRole("button", { name: "Test mic" }));
    expect(mic.recording).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play back" }));
    expect(mic.played).toBe(1);
    expect(screen.getByText(/0:00 \/ 0:03/)).toBeTruthy();
    act(() => mic.ended?.());
    expect(await screen.findByRole("button", { name: "Record again" })).toBeTruthy();

    const live = screen.getByRole("switch", { name: "Hear myself" });
    fireEvent.click(live);
    expect(mic.monitoring).toBe(true);
    expect(live.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(live);
    expect(mic.monitoring).toBe(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Play back" })).toBeTruthy());
  });
});

describe("no mic sound plays unless you start it (DUB-15)", () => {
  it("opens with Hear myself off and nothing playing, and leaving the page turns it off", async () => {
    const b = browser("KXR-428");
    const { unmount } = render(createElement(App, { platform: b.platform }));
    const live = await screen.findByRole("switch", { name: "Hear myself" });
    expect(live.getAttribute("aria-checked")).toBe("false");
    expect(b.mic.monitoring).toBe(false);
    expect(b.mic.played).toBe(0);
    fireEvent.click(live);
    expect(b.mic.monitoring).toBe(true);
    unmount();
    expect(b.mic.monitoring).toBe(false);
  });
});
