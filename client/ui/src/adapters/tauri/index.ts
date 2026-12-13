// Desktop platform: the UI's ports answered by the Rust side through Tauri.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { browserRelayWatch } from "../browser/relay";
import type { HostPort, Profile, LobbyView, Platform, PlayerPort, PlayerView, ProfilePort, WindowPort } from "../../ports";
import { browserClipboard, browserMic, browserMicChoice } from "../browser";

/** The Rust side may be older than this UI: fill in fields it does not send. */
function withWeb(p: Profile | null): Profile | null {
  return p && { ...p, webUrl: p.webUrl ?? "" };
}

const profile: ProfilePort = {
  load: async () => withWeb(await invoke<Profile | null>("profile_load")),
  save: async (draft) => withWeb(await invoke<Profile>("profile_save", { draft }))!,
  newComputerId: async () => withWeb(await invoke<Profile>("profile_new_id"))!,
};

const host: HostPort = {
  start: () => invoke("host_start"),
  remove: (peer) => invoke("host_remove", { peer }),
  subscribe(listener) {
    let stopped = false;
    const unlisten = listen<LobbyView>("lobby", (e) => listener(e.payload));
    invoke<LobbyView>("host_view").then((v) => { if (!stopped) listener(v); });
    return () => { stopped = true; unlisten.then((f) => f()); };
  },
};

const player: PlayerPort = {
  join: (code, name) => invoke("player_join", { code, name }),
  leave: () => invoke("player_leave"),
  setMicReady: (ready) => void invoke("player_mic", { ready }),
  subscribe(listener) {
    let stopped = false;
    const unlisten = listen<PlayerView>("player", (e) => listener(e.payload));
    invoke<PlayerView>("player_view").then((v) => { if (!stopped) listener(v); });
    return () => { stopped = true; unlisten.then((f) => f()); };
  },
};

const windowControls: WindowPort = {
  minimise: () => void getCurrentWindow().minimize(),
  toggleMaximise: () => void getCurrentWindow().toggleMaximize(),
  close: () => void getCurrentWindow().close(),
};

export function tauriPlatform(): Platform {
  return { device: "desktop", clipboard: browserClipboard, profile, host, player, mic: browserMic(), micChoice: browserMicChoice(), window: windowControls, relay: browserRelayWatch() };
}
