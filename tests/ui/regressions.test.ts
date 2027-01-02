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
    const lastPri = list.map(([s, b], i) => (s === ".btn.pri" && /background:var\(--accent\)/.test(b) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    expect(lastBtn).toBeGreaterThan(-1);
    expect(lastPri).toBeGreaterThan(lastBtn);
  });
});

describe("empty lists are centred and greyed out (DUB-15)", () => {
  it(".empty centres its text, in a quieter colour", () => {
    const body = rules(appCss).filter(([s]) => s === ".empty").map(([, b]) => b).join(";");
    expect(body).toMatch(/align-items:center/);
    expect(body).toMatch(/text-align:center/);
    expect(body).toMatch(/color:var\(--text2\)/);
  });
});

describe("the web app's mic meter moves (DUB-15)", () => {
  it("resumes audio that the browser started suspended, now and on the first click", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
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
  const mic = { state: "allowed" as const, devices: [], device: null, name: null, away: null, choose: () => {}, level: 0, retry: () => {} };
  const base = { status: "joined" as const, error: null, ended: null, code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [] };

  it.each([
    [{ ...base, hostAway: true }, "Jakub lost connection. Waiting for them to come back."],
    [{ ...base, hostAway: false, status: "reconnecting" as const }, "The connection was lost. Reconnecting…"],
  ])("puts the message in the footer's status area", (view, text) => {
    render(createElement(PlayerLobby, { view, mic, onAgain: () => {} }));
    const msg = screen.getByText(text);
    expect(msg.closest("footer")).toBeTruthy();
    expect(screen.queryByText("Waiting for Jakub to start.")).toBeNull();
  });
});

import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { App } from "../../client/ui/src/App";
import { browser, desktopPlayer } from "./fakes/platform";
import { openSection } from "./fakes/settings";

describe("microphone preview: record and play back, or hear yourself live (DUB-15)", () => {
  it.each([
    ["browser Join a party", () => { const b = browser("KXR-428"); render(createElement(App, { platform: b.platform })); return b.mic; }],
    ["desktop Settings", () => {
      const d = desktopPlayer();
      render(createElement(App, { platform: d.platform }));
      void screen.findByRole("link", { name: "Settings" }).then((l) => { fireEvent.click(l); return openSection("Audio"); });
      return d.mic;
    }],
  ])("%s", async (_where, open) => {
    const mic = open();
    const record = await screen.findByRole("button", { name: "Record" });
    // Off while the browser asks for the microphone (DUB-221).
    await waitFor(() => expect(record.hasAttribute("disabled")).toBe(false));
    fireEvent.click(record);
    expect(mic.recording).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(await screen.findByRole("button", { name: "Play" }));
    expect(mic.playing).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(mic.playing).toBe(false);
    expect(await screen.findByRole("button", { name: "Reset" })).toBeTruthy();

    const live = screen.getByRole("switch", { name: "Hear myself" });
    fireEvent.click(live);
    expect(mic.monitoring).toBe(true);
    expect(live.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(live);
    expect(mic.monitoring).toBe(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Play" })).toBeTruthy());
  });
});

describe("no mic sound plays unless you start it (DUB-15)", () => {
  it("opens with Hear myself off and nothing playing, and leaving the page turns it off", async () => {
    const b = browser("KXR-428");
    const { unmount } = render(createElement(App, { platform: b.platform }));
    const live = await screen.findByRole("switch", { name: "Hear myself" });
    expect(live.getAttribute("aria-checked")).toBe("false");
    expect(b.mic.monitoring).toBe(false);
    expect(b.mic.playing).toBe(false);
    await waitFor(() => expect(live.hasAttribute("disabled")).toBe(false));
    fireEvent.click(live);
    expect(b.mic.monitoring).toBe(true);
    unmount();
    expect(b.mic.monitoring).toBe(false);
  });
});

import { desktop } from "./fakes/platform";

// DUB-15 had the tab host straight away; Jakub, 16 Dec, asked for a button instead (host-flow.test.tsx "Hosting waits for a code").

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

describe("Settings sections: the list on the left, one section's rows on the right (DUB-15, DUB-81)", () => {
  it("lists each section's fields in order", async () => {
    const d = desktopPlayer();
    const { container } = render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const nav = await screen.findByRole("navigation", { name: "Settings sections" });
    expect([...nav.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Profile", "Audio", "Appearance", "Storage", "Models", "About", "Run setup again"]);
    const names: Record<string, string[]> = {};
    for (const s of ["Profile", "Audio", "Appearance", "Storage"] as const) {
      names[s] = [...(await openSection(s)).querySelectorAll(".set-name, h3")].map((l) => l.textContent!);
      expect(container.querySelectorAll(".set-open > section")).toHaveLength(1);
    }
    expect(names).toEqual({ Profile: ["Name", "Computer ID"], Audio: ["Microphone"], Appearance: ["Theme", "Accent colour", "Dark theme colours"], Storage: ["Projects folder"] });
  });

  // Jakub, 19 Dec 22:14: "Regenerate button for computer ID can be changed to refresh buton (or the same one as revert basically)".
  it("Regenerate is a square refresh icon button like Use default, with no text", async () => {
    const { platform } = desktop();
    render(createElement(App, { platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const b = await screen.findByRole("button", { name: "Regenerate" });
    expect([b.className, b.title, b.textContent]).toEqual(["fld-btn", "Regenerate", ""]);
    expect(b.querySelector('[data-icon="regenerate"]')).toBeTruthy();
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
import { openPlay } from "./fakes/play";

describe("Copy browser link never copies the relay's websocket address (DUB-15)", () => {
  const open = { status: "open" as const, code: "KXR-428", players: [] };

  it("offers no browser link when the app doesn't know where the web client is", () => {
    render(createElement(LobbyScreen, { view: { ...open, joinLink: null }, mode: "online", name: JAKUB.name, clipboard: new FakeClipboard(), onClose: () => {}, onRemove: () => {} }));
    expect(screen.queryByRole("button", { name: /Copy browser link/ })).toBeNull();
  });

});

describe("Settings has a Save button and asks before leaving with unsaved changes (DUB-15)", () => {
  it("enables Save only after a change, and says Saved in the status bar", async () => {
    const d = desktop();
    const { container } = render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(container.querySelector("footer [role=status]")?.textContent).toBe("Successfully saved."));
    expect(d.profile.saved.at(-1)?.name).toBe("Kuba");
  });

  it("asks before leaving with unsaved changes", async () => {
    const d = desktop();
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    const dialog = screen.getByRole("alertdialog", { name: "Leave without saving?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Kuba");
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByText("No projects yet")).toBeTruthy();
    expect(d.profile.saved).toEqual([]);
  });

  it("leaves without asking when nothing changed", async () => {
    render(createElement(App, { platform: desktop().platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Regenerate says what went wrong instead of doing nothing (DUB-15)", () => {
  it("shows the error in the status bar", async () => {
    const d = desktop();
    d.profile.failNewId = true;
    const { container } = render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    await waitFor(() => expect(container.querySelector("footer [role=status]")?.textContent)
      .toBe("Failed to make a new computer ID because an unexpected error happened (Command profile_new_id not found)."));
  });
});

describe("Copying the code keeps the lobby layout; the status bar says Copied (DUB-15)", () => {
  it("shows Code copied in the footer, not beside the buttons", async () => {
    const clipboard = new FakeClipboard();
    const { container } = render(createElement(LobbyScreen, {
      view: { status: "open", code: "KXR-428", joinLink: "http://localhost:8080/j/KXR-428", players: [] },
      mode: "online", name: JAKUB.name, clipboard, onClose: () => {}, onRemove: () => {} }));
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await waitFor(() => expect(container.querySelector("footer [role=status]")?.textContent).toContain("Code copied."));
    expect(container.querySelector(".party-me")?.textContent).not.toContain("copied");
  });

  it("says in the status bar when copying fails", async () => {
    const clipboard = new FakeClipboard();
    clipboard.write = async () => { throw new Error("Document is not focused"); };
    const { container } = render(createElement(LobbyScreen, {
      view: { status: "open", code: "KXR-428", joinLink: null, players: [] },
      mode: "online", name: JAKUB.name, clipboard, onClose: () => {}, onRemove: () => {} }));
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await waitFor(() => expect(container.querySelector("footer [role=status]")?.textContent).toContain("Failed to copy it"));
  });

  it("buttons never wrap their label", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.btn\{[^}]*white-space:nowrap/);
  });
});

// DUB-22: the browser link base moved from Settings to Host a party, under Online.
describe("Copy browser link's base is a setting, filled in from the build (DUB-15)", () => {
  it("shows the build's web app address and saves a new one", async () => {
    const d = desktop();
    render(createElement(App, { platform: d.platform }));
    await openPlay();
    const web = await screen.findByLabelText("Browser link base") as HTMLInputElement;
    expect(web.value).toBe("http://localhost:8080");
    fireEvent.change(web, { target: { value: "ws://localhost:7777" } });
    expect(screen.getByText("Use an address that starts with http:// or https://.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Host party" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(web, { target: { value: "https://party.example.net" } });
    fireEvent.click(screen.getByRole("button", { name: "Host party" }));
    await waitFor(() => expect(d.profile.saved.at(-1)?.webUrl).toBe("https://party.example.net"));
  });
});

describe("Settings opens when the saved profile's browser link base is empty (DUB-15)", () => {
  it("shows it empty and has nothing to save", async () => {
    const d = desktop();
    d.profile.current = { ...JAKUB, webUrl: "" };
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    expect((await screen.findByLabelText("Browser link base") as HTMLInputElement).value).toBe("");
  });
});

describe("settings from a newer version of the app (DUB-74)", () => {
  it("says so instead of running the setup, which would save over them", async () => {
    const d = desktop();
    d.profile.load = () => Promise.reject("@newer");
    render(createElement(App, { platform: d.platform }));
    expect((await screen.findByRole("alert")).textContent).toContain("Failed to read your settings because it was made by a newer version of Let's dub it! (update the app to open it).");
    expect(screen.queryByLabelText("Name")).toBeNull();
  });
});

describe("Leaving Settings right after Save does not ask (DUB-15)", () => {
  it("leaves without asking once the changes are saved", async () => {
    const d = desktop();
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Successfully saved.");
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("does not ask even if the app hands back a field it did not keep", async () => {
    const d = desktop();
    const save = d.profile.save.bind(d.profile);
    d.profile.save = async (draft) => ({ ...(await save(draft)), webUrl: "" });
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Successfully saved.");
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Leaving while Save is still in progress does not ask (DUB-15)", () => {
  it("clicks Save then Projects straight away", async () => {
    const d = desktop();
    let finish = () => {};
    const save = d.profile.save.bind(d.profile);
    d.profile.save = (draft) => new Promise((done) => { finish = () => done(save(draft)); });
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Kuba" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("link", { name: "Projects" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await act(async () => finish());
  });
});

describe("The leave dialog leaves the title bar free, so the window can still be moved (DUB-15)", () => {
  it("keeps the title bar's drag area and the window buttons above the dim layer", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    const over = Number(css.match(/\.overlay\{[^}]*z-index:(\d+)/)![1]);
    const drag = Number(css.match(/\.app:has\(\.overlay\) \.titlebar-title::after\{z-index:(\d+)\}/)![1]);
    const buttons = Number(css.match(/\.app:has\(\.overlay\) \.window-buttons\{[^}]*z-index:(\d+)/)![1]);
    expect(drag).toBeGreaterThan(over);
    expect(buttons).toBeGreaterThan(over);
  });
});

// DUB-22: the sidebar has no connection status any more; it still drops the party.
describe("After the host removes you, the sidebar shows no party (DUB-15)", () => {
  it("desktop player", async () => {
    const d = desktopPlayer();
    render(createElement(App, { platform: d.platform }));
    fireEvent.click(await screen.findByRole("link", { name: "Play" }));
    act(() => d.relay.on?.("online"));
    act(() => d.player.emit({ status: "joined", code: "YMG-548", name: "Sam" }));
    act(() => d.player.emit({ status: "ended", ended: "kicked" }));
    expect(await screen.findByText("The host removed you from the party.")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "App" });
    expect(nav.textContent).not.toContain("Offline");
    expect(nav.textContent).not.toContain("Party YMG-548");
  });

  it("browser player", async () => {
    const b = browser("YMG-548", "Ola");
    render(createElement(App, { platform: b.platform }));
    act(() => b.relay.on?.("online"));
    act(() => b.player.emit({ status: "joined", code: "YMG-548", name: "Ola" }));
    act(() => b.player.emit({ status: "ended", ended: "kicked" }));
    expect(await screen.findByText("The host removed you from the party.")).toBeTruthy();
    // The web version has no sidebar at all now (Jakub, 19 Dec 20:12).
    expect(screen.queryByRole("navigation", { name: "App" })).toBeNull();
  });
});

describe("The browser link base drops a trailing slash when saved, as the app stores it (DUB-15)", () => {
  it("shows and saves it without the slash", async () => {
    const d = desktop();
    render(createElement(App, { platform: d.platform }));
    await openPlay();
    fireEvent.change(await screen.findByLabelText("Browser link base"), { target: { value: "https://party.example.net/" } });
    fireEvent.click(screen.getByRole("button", { name: "Host party" }));
    await waitFor(() => expect(d.profile.saved.at(-1)?.webUrl).toBe("https://party.example.net"));
  });
});

describe("The host's status bar says when the connection drops (DUB-15)", () => {
  // Can't reach the relay shows on the Host card since DUB-36 (party-modes.test.tsx).
  it.each([
    ["reconnecting", "The connection was lost. Reconnecting…"],
  ] as const)("%s", (status, text) => {
    const { container } = render(createElement(LobbyScreen, {
      view: { status, code: "KXR-428", joinLink: null, players: [] },
      mode: "online", name: JAKUB.name, clipboard: new FakeClipboard(), onClose: () => {}, onRemove: () => {} }));
    expect(container.querySelector("footer .message")?.textContent).toBe(text);
  });
});

describe("\"No scroll in settings (they dont fit on smaller screen)\" (DUB-7)", () => {
  it("the main area may shrink below its content, so the settings page scrolls instead of being cut off", () => {
    const list = rules(appCss);
    const main = list.filter(([sel]) => sel === ".main").map(([, b]) => b).join(";");
    expect(main).toMatch(/flex-direction:column/);
    expect(main).toMatch(/min-height:0/);
    expect(list.find(([sel]) => sel === ".form-page")?.[1]).toMatch(/min-height:0/);
    expect(list.find(([sel]) => sel === ".set-open")?.[1]).toMatch(/overflow-y:auto/);
  });
});
