// Desktop platform: the UI's ports answered by the Rust side through Tauri.
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { browserRelayWatch } from "../browser/relay";
import type { HostPort, Profile, LobbyView, FindStep, PickerPort, Platform, PlayerPort, PlayerView, ProfilePort, Project, ProjectsPort, Script, SpeechPort, WindowPort } from "../../ports";
import { VIDEO_EXTENSIONS } from "../../ports";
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

const projects: ProjectsPort = {
  list: () => invoke("projects_list"),
  create: (path, name) => invoke("project_create", { path, name: name ?? null }),
  retry: (id) => invoke("project_retry", { id }),
  remove: (id) => invoke("project_remove", { id }),
  rename: (id, name) => invoke("project_rename", { id, name }),
  reveal: (id) => invoke("project_reveal", { id }),
  videoUrl: async (id) => convertFileSrc(await invoke<string>("project_video", { id })),
  pictureUrl: async (id) => convertFileSrc(await invoke<string>("project_picture_path", { id })),
  waveform: async (id) => new Uint8Array(await invoke<ArrayBuffer>("project_waveform_bytes", { id })),
  script: (id) => invoke("project_script", { id }),
  saveScript: (id, script) => invoke("project_script_save", { id, script }),
  subscribe(listener) {
    const unlisten = listen<Project>("project", (e) => listener(e.payload));
    return () => void unlisten.then((f) => f());
  },
  folder: () => invoke("projects_folder"),
  setFolder: (path) => invoke("projects_set_folder", { path }),
};

const picker: PickerPort = {
  video: async () => (await open({ title: "Pick a video", filters: [{ name: "Videos", extensions: VIDEO_EXTENSIONS }] })) as string | null,
  folder: async () => (await open({ title: "Projects folder", directory: true })) as string | null,
  onFileDrag(listener) {
    const stop = getCurrentWebview().onDragDropEvent((e) => {
      const p = e.payload;
      if (p.type === "enter" || p.type === "over") listener({ kind: "over" });
      else if (p.type === "drop") listener({ kind: "drop", paths: p.paths });
      else listener({ kind: "leave" });
    });
    return () => void stop.then((f) => f());
  },
};

const windowControls: WindowPort = {
  minimise: () => void getCurrentWindow().minimize(),
  toggleMaximise: () => void getCurrentWindow().toggleMaximize(),
  close: () => void getCurrentWindow().close(),
};

const speech: SpeechPort = {
  model: () => invoke("speech_model"),
  download(progress) {
    const ch = new Channel<number>();
    ch.onmessage = progress;
    return invoke("speech_model_download", { progress: ch });
  },
  find(id, hints, progress) {
    const ch = new Channel<{ step: FindStep; percent: number }>();
    ch.onmessage = (m) => progress(m.step, m.percent);
    return invoke<Script>("project_find_lines", { id, characters: hints.characters, language: hints.language, progress: ch });
  },
  stop() { void invoke("speech_stop"); },
};

export function tauriPlatform(): Platform {
  return { device: "desktop", clipboard: browserClipboard, profile, host, player, mic: browserMic(), micChoice: browserMicChoice(), window: windowControls, relay: browserRelayWatch(), projects, picker, speech };
}
