// Desktop platform: the UI's ports answered by the Rust side through Tauri.
import { getVersion } from "@tauri-apps/api/app";
import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { browserRelayWatch } from "../browser/relay";
import type { HostPort, Profile, LobbyView, PartyLinksPort, PickerPort, Platform, PlayerPort, PlayerView, ProfilePort, Project, ProjectsPort, Script, SpeechDownload, SpeechPort, TakesPort, WindowPort, LocalServerPort, LogLine, ServerStatus, ClipFile, Exported, ExportInfo, ExportPort, ExportStep, ResultFiles, Saved, DubbedVideo, VideosPort, UpdateOffer, UpdatesPort, VoicesStep } from "../../ports";
import { PROJECT_FILE_EXTENSION, VIDEO_EXTENSIONS } from "../../ports";
import { isMac } from "../../components/keys";
import { webAudioSound } from "../webaudio";
import { webAudioBeep } from "../webaudio/beep";
import { browserClipboard, browserMic, browserMicChoice, browserLanguage, browserHostingChoice, browserJoinServer, isWebKitGtk } from "../browser";
import { undoKeys } from "./undoKeys";
import { browserTakeShelf } from "../browser/takeShelf";
import { t } from "../../language";

/** Goes round before a path gets too long for Linux. */
let changes = 0;

/** Addresses for videos and sounds that keep their names when they're written again: others with every call, so the web
 *  view reads the files again. Linux's player takes a query as part of the file's name, but any number of slashes in
 *  front of the path (DUB-168). */
export function freshSrc(): (path: string) => string {
  if (!isWebKitGtk(navigator.userAgent)) {
    const t = Date.now();
    return (path) => `${convertFileSrc(path)}?t=${t}`;
  }
  const slashes = "/".repeat((changes = (changes + 1) % 200));
  return (path) => convertFileSrc(slashes + path);
}

const profile: ProfilePort = {
  load: () => invoke<Profile | null>("profile_load"),
  save: (draft) => invoke<Profile>("profile_save", { draft }),
  newComputerId: () => invoke<Profile>("profile_new_id"),
};

const server: LocalServerPort = {
  status: () => invoke<ServerStatus>("server_status"),
  start: (port, web) => invoke<ServerStatus>("server_start", { port, web: !!web }),
  allow: (prompt) => invoke<ServerStatus>("server_allow", { prompt }),
  stop: () => invoke("server_stop"),
  disconnect: (id) => invoke("server_disconnect", { id }),
  logs: () => invoke<LogLine[]>("server_logs"),
  clearLogs: () => invoke("server_clear_logs"),
};

const host: HostPort = {
  start: (relay) => invoke("host_start", { relay }),
  remove: (peer) => invoke("host_remove", { peer }),
  leftOpen: () => invoke("host_left_open"),
  reopen: async () => {
    const { recording, exported } = await invoke<{ recording: boolean | null; exported: string | null }>("host_reopen");
    return { game: recording === null ? null : recording ? "recording" : "ended", exported };
  },
  closeLeft: () => invoke("host_close_left"),
  leave: () => invoke("host_leave"),
  rename: (name) => invoke("host_rename", { name }),
  setCast: (cast, project) => invoke("host_set_cast", { cast, project: project ?? null }),
  startRecording: () => invoke("host_start_recording"),
  endRecording: () => invoke("host_end_recording"),
  cancelGame: () => invoke("host_cancel_game"),
  setInLobby: (here) => void invoke("host_in_lobby", { here }),
  assign: (id, part) => invoke("host_assign", { id, part }),
  offerProject: (on) => invoke("host_project_offer", { on }),
  subscribe(listener) {
    let stopped = false;
    const unlisten = listen<LobbyView>("lobby", (e) => listener(e.payload));
    invoke<LobbyView>("host_view").then((v) => { if (!stopped) listener(v); });
    return () => { stopped = true; unlisten.then((f) => f()); };
  },
};

/** Subtitles as the page's own file: it may not show them from the address the app serves files at. They are small, so they
 *  stay until the app closes. */
const ownSubtitles = (vtt: BlobPart) => URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));

/** The last take sent: what comes after it waits until the app has it. */
let lastTake = Promise.resolve();

const player: PlayerPort = {
  join: (code, name, server) => invoke("player_join", { code, name, relay: server ?? "" }),
  leave: () => invoke("player_leave"),
  rename: (name) => invoke("player_rename", { name }),
  setInLobby: (here) => void invoke("player_in_lobby", { here }),
  clips: async () => (await invoke<ClipFile[]>("player_clips")).map((c) => ({ ...c, url: convertFileSrc(c.url) })),
  async result() {
    const r = await invoke<ResultFiles | null>("player_result");
    if (!r) return null;
    // The same names each party.
    const src = freshSrc();
    const subtitles = await fetch(src(r.subtitles)).then(async (f) => (f.ok ? ownSubtitles(await f.text()) : ""), () => "");
    return { ...r, video: r.video && src(r.video), subtitles };
  },
  saveResult: () => invoke<Saved>("player_result_save"),
  wantProject: () => invoke("player_want_project"),
  keepResult: () => invoke("player_keep_result"),
  saveProject: () => invoke<Saved>("player_project_save"),
  showFile: (path) => void invoke("export_show", { path }),
  setAtRecord: (on) => void lastTake.then(() => invoke("player_at_record", { on })),
  setTaking: (on) => void invoke("player_taking", { on }),
  wantClips: () => invoke("player_want_clips"),
  sendTake: (line, startMs, rec, tries = 1, normalize = true) => {
    const s = rec.samples;
    const body = new Uint8Array(s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength));
    const sent = invoke<void>("player_send_take", body, { headers: { line, "start-ms": String(Math.round(startMs)), rate: String(rec.rate), tries: String(tries), normalize: String(normalize) } });
    lastTake = sent.catch(() => {});
    return sent;
  },
  subscribe(listener) {
    let stopped = false;
    const unlisten = listen<PlayerView>("player", (e) => listener(e.payload));
    invoke<PlayerView>("player_view").then((v) => { if (!stopped) listener(v); });
    return () => { stopped = true; unlisten.then((f) => f()); };
  },
};

const takes: TakesPort = {
  list: (project) => invoke("takes_list", { project }),
  start: (project) => invoke("game_start", { project }),
  end: () => invoke("game_end"),
  left: () => invoke("game_left"),
  goOn: (id) => invoke("game_go_on", { id }),
  drop: (id) => invoke("game_drop", { id }),
  stage: (ended, exported) => invoke("game_stage", { ended, exported }),
  save: (project, line, startMs, rec, normalize = true) => {
    const s = rec.samples;
    const body = new Uint8Array(s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength));
    return invoke("take_save", body, { headers: { project, line, "start-ms": String(Math.round(startMs)), rate: String(rec.rate), normalize: String(normalize) } });
  },
  normalize: (project, line, on) => invoke("take_normalize", { project, line, on }),
  use: (project, line, number) => invoke("take_use", { project, line, number }),
  clear: (project, line) => invoke("take_clear", { project, line }),
  keep: (project, line) => invoke("take_keep", { project, line }),
  move: (project, line, offsetMs) => invoke("take_move", { project, line, offsetMs }),
  later: (project, line, on) => invoke("take_later", { project, line, on }),
  waveform: async (project, line, number) => new Uint8Array(await invoke<ArrayBuffer>("take_waveform", { project, line, number })),
  // Match original volume writes the same file.
  audioUrl: async (project, line, number) => freshSrc()(await invoke<string>("take_path", { project, line, number })),
};

const partyLinks: PartyLinksPort = {
  // As project files: one from before the page was there waits in the app, a later one comes with an event (DUB-201).
  onOpened(listener) {
    let live = true;
    const take = () => void invoke<string | null>("party_link_opened").then((link) => { if (live && link) listener(link); });
    const unlisten = listen("party-link", take);
    take();
    return () => { live = false; void unlisten.then((f) => f()); };
  },
};

/** Moves the projects or the dubbed videos to another folder, until `stop` (DUB-68). */
const moveTo = (command: string, path: string, onProgress: (percent: number) => void, stop: AbortSignal) => {
  const progress = new Channel<number>();
  progress.onmessage = onProgress;
  stop.addEventListener("abort", () => void invoke("move_stop"), { once: true });
  return invoke<{ left: boolean; moved?: [string, string][] }>(command, { path, progress });
};

const projects: ProjectsPort = {
  list: () => invoke("projects_list"),
  create: (path, name, hints, part) => invoke("project_create", { path, name: name ?? null, hints: hints ?? { characters: null, language: null }, fromMs: part?.fromMs ?? null, toMs: part?.toMs ?? null }),
  recut: (id, parts) => invoke("project_recut", { id, parts }),
  stop: (id) => invoke("project_stop", { id }),
  lookLink: (text) => invoke("link_look", { text }),
  createFromLink: (part, name, hints) => invoke("project_create_link", { ...part, name, hints: hints ?? { characters: null, language: null } }),
  retry: (id) => invoke("project_retry", { id }),
  remove: (id) => invoke("project_remove", { id }),
  rename: (id, name) => invoke("project_rename", { id, name }),
  reveal: (id) => invoke("project_reveal", { id }),
  exportFile: (id, path) => invoke("project_export", { id, path }),
  importFile: (path, again) => invoke("project_import", { path, again: again ?? false }),
  // Files opened before the page was there wait in the app; later ones come with an event (DUB-52).
  onOpened(listener) {
    let live = true;
    const take = () => void invoke<string[]>("projects_opened").then((paths) => { if (live && paths.length) listener(paths); });
    const unlisten = listen("project-file", take);
    take();
    return () => { live = false; void unlisten.then((f) => f()); };
  },
  onFileWaiting(listener) {
    const unlisten = listen("project-file", listener);
    return () => void unlisten.then((f) => f());
  },
  showFile: (path) => void invoke("export_show", { path }),
  videoUrl: async (id) => freshSrc()(await invoke<string>("project_video", { id })),
  preview: async (path) => {
    const p = await invoke<{ lengthMs: number; picture: string | null }>("video_preview", { path });
    return { lengthMs: p.lengthMs, pictureUrl: p.picture && convertFileSrc(p.picture) };
  },
  previewAt: async (path, ms) => convertFileSrc(await invoke<string>("video_picture", { path, atMs: Math.round(ms) })),
  pictureUrl: async (id) => convertFileSrc(await invoke<string>("project_picture_path", { id })),
  waveform: async (id) => new Uint8Array(await invoke<ArrayBuffer>("project_waveform_bytes", { id })),
  originals: async (id) => {
    const list = await invoke<{ line: string; character: string; fromMs: number; toMs: number; path: string; wave: number[] }[]>("project_originals", { id });
    // The files keep their names when they're made again.
    const src = freshSrc();
    return list.map(({ path, wave, ...v }) => ({ ...v, url: src(path), wave: Uint8Array.from(wave) }));
  },
  lineSounds: (id, line, fromMs, toMs) => invoke<ArrayBuffer>("project_line_sounds", { id, line, fromMs: Math.round(fromMs), toMs: Math.round(toMs) }),
  onVoicesProgress(id, listener) {
    const unlisten = listen<[string, VoicesStep, number]>("voices-progress", (e) => { if (e.payload[0] === id) listener(e.payload[2], e.payload[1]); });
    return () => void unlisten.then((f) => f());
  },
  onOriginals(id, listener) {
    const unlisten = listen<string>("voices", (e) => { if (e.payload === id) listener(); });
    return () => void unlisten.then((f) => f());
  },
  script: (id) => invoke("project_script", { id }),
  saveScript: (id, script) => invoke("project_script_save", { id, script }),
  needsVoices: (id) => invoke("project_needs_voices", { id }),
  voicing: (id) => invoke("project_voicing", { id }),
  regenerateVoices: (id) => invoke("project_regenerate_voices", { id }),
  regenerateLines: (id, voices, hints) => invoke("project_regenerate_lines", { id, voices, hints }),
  subscribe(listener) {
    const unlisten = listen<Project>("project", (e) => listener(e.payload));
    return () => void unlisten.then((f) => f());
  },
  folder: () => invoke("projects_folder"),
  setFolder: (path) => invoke("projects_set_folder", { path }),
  moveFolder: (path, onProgress, stop) => moveTo("projects_move_folder", path, onProgress, stop),
};

const picker: PickerPort = {
  video: async () => (await open({ title: t("files.pick_video"), filters: [{ name: t("files.videos"), extensions: VIDEO_EXTENSIONS }] })) as string | null,
  folder: async (title, start) => (await open({ title, directory: true, ...(start ? { defaultPath: start } : {}) })) as string | null,
  projectFile: async () => (await open({ title: t("files.import"), filters: [{ name: t("files.project"), extensions: [PROJECT_FILE_EXTENSION] }] })) as string | null,
  async saveProjectFile(projectName) {
    const ask = (defaultPath: string) => save({ title: t("files.export"), defaultPath, filters: [{ name: t("files.project"), extensions: [PROJECT_FILE_EXTENSION] }] });
    let path = await ask(await invoke<string>("project_file_name", { name: projectName }));
    // A name typed without its ending, where there is such a file: asked again with the ending, the system says so (DUB-217).
    for (let there; path && (there = await invoke<string | null>("project_file_there", { path })); ) path = await ask(there);
    return path;
  },
  onFileDrag(listener) {
    // A picture or a link of the app's own has no files (DUB-217).
    let files = false;
    const stop = getCurrentWebview().onDragDropEvent((e) => {
      const p = e.payload;
      if (p.type === "enter") files = p.paths.length > 0;
      if (!files) return;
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
  onMaximised(heard) {
    let live = true;
    const ask = () => void getCurrentWindow().isMaximized().then((is) => { if (live) heard(is); }, () => {});
    ask();
    const stop = getCurrentWindow().onResized(ask);
    return () => { live = false; void stop.then((f) => f()); };
  },
  // `destroy` closes without asking the holder.
  close: () => void getCurrentWindow().destroy(),
  holdClose(ask) {
    const stop = getCurrentWindow().onCloseRequested((e) => { e.preventDefault(); ask(); });
    return () => void stop.then((f) => f());
  },
};

/** macOS draws the window's buttons itself (tauri.macos.conf.json). */
const macWindow: WindowPort = { ...windowControls, system: true };

/** One download for the whole app: a screen opened later joins it. */
let modelDownload: { now: SpeechDownload; listeners: Set<(p: SpeechDownload) => void>; done: Promise<void> } | null = null;
const speech: SpeechPort = {
  model: () => invoke("speech_model"),
  languages: () => invoke("speech_languages"),
  findDefaults: () => invoke("find_defaults"),
  remove: () => invoke("speech_model_remove"),
  download(progress) {
    if (modelDownload) {
      modelDownload.listeners.add(progress);
      return modelDownload.done;
    }
    const run = { now: { percent: 0, files: {} } as SpeechDownload, listeners: new Set([progress]), done: Promise.resolve() };
    const ch = new Channel<{ path: string; percent: number; all: number }>();
    ch.onmessage = (p) => {
      run.now = { percent: p.all, files: { ...run.now.files, [p.path]: p.percent } };
      for (const l of run.listeners) l(run.now);
    };
    run.done = invoke<void>("speech_model_download", { progress: ch }).finally(() => { modelDownload = null; });
    modelDownload = run;
    return run.done;
  },
  running: () => modelDownload && modelDownload.now,
  stop() { void invoke("speech_stop"); },
};

/** The dubbed video in an export folder, as a URL to play. */
const dubbedUrl = async (folder: string) => { const p = await invoke<string | null>("export_preview", { folder }); return p ? freshSrc()(p) : null; };
const dubbedSubtitles = async (folder: string) => { const vtt = await invoke<string | null>("export_subtitles", { folder }); return vtt && ownSubtitles(vtt); };

const exporter: ExportPort = {
  // The user's clock, for the time in the export's name (Jakub, 17 Dec 23:54).
  info: (project) => invoke<ExportInfo>("export_info", { project, offsetMin: -new Date().getTimezoneOffset() }),
  async run(project, options, onProgress, onStep) {
    const unlisten = await listen<number>("export", (e) => onProgress(e.payload));
    const unlistenStep = await listen<[ExportStep, number]>("export-step", (e) => onStep?.(...e.payload));
    try {
      return await invoke<Exported>("export_run", { project, options, offsetMin: -new Date().getTimezoneOffset() });
    } finally {
      unlisten();
      unlistenStep();
    }
  },
  send: (project, folder) => invoke<Exported>("export_send", { project, folder }),
  show: (path) => void invoke("export_show", { path }),
  preview: dubbedUrl,
  subtitles: dubbedSubtitles,
  stop: () => void invoke("export_stop"),
};

const videos: VideosPort = {
  list: async () => (await invoke<(DubbedVideo & { picture?: string | null })[]>("videos_list"))
    .map(({ picture, ...v }) => ({ ...v, pictureUrl: picture ? convertFileSrc(picture) : null })),
  show: (path) => invoke("export_show", { path }),
  url: dubbedUrl,
  subtitles: dubbedSubtitles,
  remove: (folder) => invoke("videos_remove", { folder }),
  rename: (folder, name) => invoke("videos_rename", { folder, name }),
  folder: () => invoke("library_folder"),
  setFolder: (path) => invoke("library_set_folder", { path }),
  moveFolder: (path, onProgress, stop) => moveTo("library_move_folder", path, onProgress, stop),
};

const updates: UpdatesPort = {
  check: () => invoke<UpdateOffer | null>("update_check").catch(() => null),
  install(progress) {
    const ch = new Channel<number>();
    ch.onmessage = progress;
    return invoke<void>("update_install", { progress: ch });
  },
  openPage: () => void invoke("update_open_page"),
};

export function tauriPlatform(): Platform {
  if (isWebKitGtk(navigator.userAgent)) undoKeys();
  const clipboard = { ...browserClipboard, read: () => invoke<string>("clipboard_text") };
  return { device: "desktop", clipboard, profile, host, player, mic: browserMic(), micChoice: browserMicChoice(), language: browserLanguage(), hosting: browserHostingChoice(), joinServer: browserJoinServer("letsdubit.joinServer.2"), server, updates, version: getVersion, defaultRelay: () => invoke<string>("defaults_relay"), defaultWeb: () => invoke<string>("defaults_web"), window: isMac() ? macWindow : windowControls, relay: browserRelayWatch(), partyLinks, projects, takes, takeShelf: browserTakeShelf(), picker, speech, exporter, videos, sound: webAudioSound(), beep: webAudioBeep() };
}
