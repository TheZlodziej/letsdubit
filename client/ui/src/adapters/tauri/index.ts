// Desktop platform: the UI's ports answered by the Rust side through Tauri.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { HostPort, LobbyView, Platform, ProfilePort, WindowPort } from "../../ports";
import { browserClipboard } from "../browser";

const profile: ProfilePort = {
  load: () => invoke("profile_load"),
  save: (draft) => invoke("profile_save", { draft }),
};

const host: HostPort = {
  start: () => invoke("host_start"),
  subscribe(listener) {
    let stopped = false;
    const unlisten = listen<LobbyView>("lobby", (e) => listener(e.payload));
    invoke<LobbyView>("host_view").then((v) => { if (!stopped) listener(v); });
    return () => { stopped = true; unlisten.then((f) => f()); };
  },
};

const windowControls: WindowPort = {
  minimise: () => void getCurrentWindow().minimize(),
  toggleMaximise: () => void getCurrentWindow().toggleMaximize(),
  close: () => void getCurrentWindow().close(),
};

export function tauriPlatform(): Platform {
  return { device: "desktop", clipboard: browserClipboard, profile, host, window: windowControls };
}
