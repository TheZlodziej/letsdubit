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

import { desktop } from "./fakes/platform";

describe("the Host a party tab hosts straight away (DUB-15)", () => {
  it("starts a party on click, with no button to press, and opens its lobby", async () => {
    const d = desktop();
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    expect(d.host.starts).toBe(1);
    expect(screen.queryByRole("button", { name: "Host a party" })).toBeNull();
    expect(screen.getByText("Starting your party…")).toBeTruthy();
    act(() => d.host.emit({ status: "open", code: "KXR-428" }));
    expect(screen.getByRole("link", { name: "Lobby" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("KXR-428")).toBeTruthy();
  });
});

describe("Join a party is a short list of fields with no section names (DUB-15)", () => {
  it("has no section headings and reserves no space for errors", async () => {
    const b = browser("KXR-428");
    const { container } = render(createElement(App, { platform: b.platform }));
    await screen.findByRole("button", { name: "Join party" });
    expect(container.querySelectorAll("form h2").length).toBe(0);
    for (const id of ["code", "name"]) {
      expect((container.querySelector(`#${id}`) as HTMLInputElement).style.height).toBe("");
      expect(container.querySelector(`#${id}-msg`)).toBeNull();
    }
  });
});

describe("Settings is laid out like a table: label on the left, control on the right (DUB-15)", () => {
  it("puts each setting in a row with its label", async () => {
    const d = desktopPlayer();
    const { container } = render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const rows = [...container.querySelectorAll(".set-row")];
    expect(rows.map((r) => r.querySelector(".set-label")?.textContent)).toEqual(["Name", "Computer ID", "Relay server", "Microphone", "Theme"]);
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.set-row\{[^}]*display:grid;grid-template-columns:\d+px/);
  });

  it("shows the computer ID as text you can't edit, with Regenerate", async () => {
    const d = desktop();
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const id = screen.getByText(JAKUB.installId);
    expect(id.closest("input, [contenteditable]")).toBeNull();
    expect(id.classList.contains("fld")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByText("dp-0000-1111-2222")).toBeTruthy();
    expect(d.profile.newIds).toBe(1);
  });
});

describe("the microphone picker is as tall as the other fields (DUB-15)", () => {
  it("has no height of its own", async () => {
    render(createElement(App, { platform: browser("KXR-428").platform }));
    const pick = await screen.findByRole("combobox", { name: "Microphone" });
    expect((pick as HTMLElement).style.height).toBe("");
  });
});

import { LobbyScreen } from "../../client/ui/src/features/lobby/LobbyScreen";
import { FakeClipboard, JAKUB } from "./fakes/platform";

describe("Copy browser link never copies the relay's websocket address (DUB-15)", () => {
  const open = { status: "open" as const, code: "KXR-428", players: [] };

  it("offers no browser link when the app doesn't know where the web client is", () => {
    render(createElement(LobbyScreen, { view: { ...open, joinLink: null }, profile: JAKUB, clipboard: new FakeClipboard(), onHost: () => {}, onRemove: () => {} }));
    expect(screen.queryByRole("button", { name: /Copy browser link/ })).toBeNull();
  });

});

describe("Settings sections stand out, with their settings in a table under each title (DUB-15)", () => {
  it("gives each section a title and description, then a bordered table of rows", async () => {
    const d = desktopPlayer();
    const { container } = render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const sections = [...container.querySelectorAll("section.set-group")];
    expect(sections.map((s) => s.querySelector("h2")?.textContent)).toEqual(["Profile", "Connection", "Audio", "Appearance"]);
    for (const s of sections) {
      expect(s.querySelector(".set-desc")?.textContent).toBeTruthy();
      expect(s.querySelectorAll(".set-table > .set-row").length).toBeGreaterThan(0);
    }
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.set-h\{[^}]*font-size:1[5-9]px/);
    expect(css).toMatch(/\.set-table\{[^}]*border:1px solid var\(--line\)/);
    expect(css).toMatch(/\.set-table>\.set-row\+\.set-row\{[^}]*border-top/);
  });
});
