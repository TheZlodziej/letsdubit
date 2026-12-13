// In-memory stand-ins for the UI's ports, so screens can be tested without Tauri.
import type { ClipboardPort, HostPort, LobbyView, Platform, Profile, ProfileDraft, ProfilePort, WindowPort } from "../../../client/ui/src/ports";

export class FakeProfile implements ProfilePort {
  saved: ProfileDraft[] = [];
  constructor(public current: Profile | null = null) {}
  async load() { return this.current; }
  async save(d: ProfileDraft) {
    this.saved.push(d);
    this.current = { ...d, name: d.name.trim(), relayUrl: d.relayUrl.trim(), installId: this.current?.installId ?? "dp-7f3a-91c2-e04b" };
    return this.current;
  }
}

export const IDLE: LobbyView = { status: "idle", code: null, joinLink: null, players: [] };

export class FakeHost implements HostPort {
  starts = 0;
  private listeners = new Set<(v: LobbyView) => void>();
  view: LobbyView = IDLE;
  async start() { this.starts++; }
  subscribe(cb: (v: LobbyView) => void) {
    this.listeners.add(cb);
    cb(this.view);
    return () => this.listeners.delete(cb);
  }
  emit(v: Partial<LobbyView>) {
    this.view = { ...this.view, ...v };
    for (const cb of this.listeners) cb(this.view);
  }
}

export class FakeClipboard implements ClipboardPort {
  text = "";
  async write(t: string) { this.text = t; }
}

export class FakeWindow implements WindowPort {
  calls: string[] = [];
  minimise() { this.calls.push("minimise"); }
  toggleMaximise() { this.calls.push("toggleMaximise"); }
  close() { this.calls.push("close"); }
}

export const JAKUB: Profile = { name: "Jakub", relayUrl: "wss://dub.example.net/relay", theme: "dark", installId: "dp-7f3a-91c2-e04b" };

export function desktop(profile: Profile | null = JAKUB) {
  const p = { profile: new FakeProfile(profile), host: new FakeHost(), clipboard: new FakeClipboard(), window: new FakeWindow() };
  const platform: Platform = { device: "desktop", ...p };
  return { platform, ...p };
}
