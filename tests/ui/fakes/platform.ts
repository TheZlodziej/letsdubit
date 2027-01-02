// In-memory stand-ins for the UI's ports, so screens can be tested without Tauri.
import { afterEach } from "vitest";
import type { Browser,
  ClipboardPort, FileDrag, Script, HostPort, PickerPort, Project, ProjectsPort, LobbyView, MicChoice, MicDevice, MicPort, MicState, NameStore, Platform, PlayerPort, PlayerView, Profile, ProfileDraft,
  ProfilePort, WindowPort, RelayState, RelayWatch, SpeechDownload, SpeechPort, FindHints, LinkFrames, LinkPart, Part, LineTake, PreviousTake, Recording, TakesPort, TakeState, Hosting, HostingChoice, LocalServerPort, LogLine, ServerStatus, CastCharacter, CastPart, ClipFile, ExportInfo, ExportOptions, ExportPort, ResultFiles, Saved, DubbedVideo, VideosPort, OriginalVoice, BeepPort, SoundPort, VoicesStep } from "../../../client/ui/src/ports";

export class FakeProfile implements ProfilePort {
  saved: ProfileDraft[] = [];
  constructor(public current: Profile | null = null) {}
  async load() { return this.current; }
  async save(d: ProfileDraft) {
    this.saved.push(d);
    this.current = { ...d, name: d.name.trim(), relayUrl: d.relayUrl.trim(), webUrl: d.webUrl.trim(), installId: this.current?.installId ?? "dp-7f3a-91c2-e04b" };
    return this.current;
  }
  newIds = 0;
  failNewId = false;
  async newComputerId() {
    if (this.failNewId) throw "Command profile_new_id not found";
    this.newIds++;
    this.current = { ...this.current!, installId: "dp-0000-1111-2222" };
    return this.current;
  }
}

export const IDLE: LobbyView = { status: "idle", code: null, joinLink: null, players: [] };

export class FakeHost implements HostPort {
  starts = 0;
  /** The relay each start used (DUB-22). */
  started: string[] = [];
  removed: number[] = [];
  /** Casts set and parts given (DUB-9). */
  casts: CastCharacter[][] = [];
  parts: [string, CastPart][] = [];
  private listeners = new Set<(v: LobbyView) => void>();
  view: LobbyView = IDLE;
  async start(relayUrl: string) { this.starts++; this.started.push(relayUrl); this.emit({ status: "connecting", code: null, joinLink: null, players: [] }); }
  async remove(peer: number) { this.removed.push(peer); this.emit({ removed: [...this.removed] }); }
  /** Left the party (DUB-25: switching where to host, stopping the server). */
  leaves = 0;
  async leave() { this.leaves++; this.emit(IDLE); }
  /** Names asked for in the lobby (DUB-36). */
  renames: string[] = [];
  async rename(name: string) { this.renames.push(name); }
  /** New code: the lobby left and hosted again on this server (DUB-25). */
  recordingStarts = 0;
  async startRecording() { this.recordingStarts++; this.emit({ recording: true }); }
  /** Recording ended for everyone (DUB-26). */
  recordingEnds = 0;
  async endRecording() { this.recordingEnds++; this.emit({ recording: false }); }
  /** Games cancelled: the host left before the end (DUB-62). */
  cancels = 0;
  async cancelGame() { this.cancels++; this.emit({ recording: false }); }
  /** What the players were told (DUB-138): in the lobby, or on Progress, Record or Result. */
  inLobby: boolean[] = [];
  setInLobby(here: boolean) { this.inLobby.push(here); }
  /** The project each cast came from (DUB-10). */
  castProjects: (string | undefined)[] = [];
  async setCast(c: CastCharacter[], project?: string) { this.casts.push(c); this.castProjects.push(project); this.emit({ cast: c.map((x) => ({ id: x.id, part: { kind: "original" } as CastPart, clips: { sent: 0, failed: 0, total: x.lines } })) }); }
  /** Players allowed or not to save the project (DUB-55); packing ends when the test calls packed(). */
  offers: boolean[] = [];
  packed: (() => void) | null = null;
  offerProject(on: boolean) {
    this.offers.push(on);
    if (!on) { this.emit({ projectOffered: false }); return Promise.resolve(); }
    return new Promise<void>((done) => { this.packed = () => { this.emit({ projectOffered: true }); done(); }; });
  }
  async assign(id: string, part: CastPart) { this.parts.push([id, part]); this.emit({ cast: (this.view.cast ?? []).map((c) => c.id === id ? { ...c, part } : c) }); }
  /** The party the last run left open (DUB-148), and what was asked for it. */
  left: import("../../../client/ui/src/ports").LeftParty | null = null;
  leftCalls: string[] = [];
  async leftOpen() { return this.left; }
  leftGame: "recording" | "ended" | null = null;
  /** The folder that game was exported to. */
  leftExport: string | null = null;
  async reopen() { this.leftCalls.push("reopen"); this.emit({ status: "reconnecting", code: "KXR-428" }); return { game: this.leftGame, exported: this.leftExport }; }
  async closeLeft() { this.leftCalls.push("close"); }
  subscribe(cb: (v: LobbyView) => void) {
    this.listeners.add(cb);
    cb(this.counted());
    return () => this.listeners.delete(cb);
  }
  emit(v: Partial<LobbyView>) {
    this.view = { ...this.view, ...v };
    for (const cb of this.listeners) cb(this.counted());
  }
  /** The missing lines, where a test doesn't say them, as the host counts them (DUB-148). */
  private counted(): LobbyView {
    const missing = (c: NonNullable<LobbyView["cast"]>[number]) => (this.view.recording && c.part.kind !== "original" ? (c.clips?.total ?? 0) - (c.kept ?? 0) : 0);
    return { ...this.view, cast: this.view.cast?.map((c) => ({ missing: missing(c), ...c })) };
  }
}

export class FakeClipboard implements ClipboardPort {
  text = "";
  async write(t: string) { this.text = t; }
  async read() { return this.text; }
}

/** `held` is what the system's close (Alt+F4, the taskbar, a Mac's button) asks while the app holds it (DUB-114). */
export class FakeWindow implements WindowPort {
  calls: string[] = [];
  held: (() => void) | null = null;
  /** Says that it was maximised, or isn't any more. */
  maximised: ((is: boolean) => void) | null = null;
  onMaximised(heard: (is: boolean) => void) { this.maximised = heard; return () => { this.maximised = null; }; }
  minimise() { this.calls.push("minimise"); }
  toggleMaximise() { this.calls.push("toggleMaximise"); }
  close() { this.calls.push("close"); }
  holdClose(ask: () => void) { this.held = ask; return () => { this.held = null; }; }
}

/** A Mac's window: the system draws its buttons (DUB-91). */
export class FakeMacWindow extends FakeWindow {
  system = true as const;
}

export const JAKUB: Profile = { name: "Jakub", relayUrl: "wss://dub.example.net/relay", webUrl: "http://localhost:8080", theme: "dark", colours: { light: {}, dark: {} }, installId: "dp-7f3a-91c2-e04b" };

export class FakeRelay implements RelayWatch {
  watching: string[] = [];
  on: ((s: RelayState) => void) | null = null;
  stopped = 0;
  watch(url: string, on: (s: RelayState) => void) {
    this.watching.push(url);
    this.on = on;
    return () => { this.stopped++; this.on = null; };
  }
}

export class FakeProjects implements ProjectsPort {
  rows: Project[] = [];
  created: string[] = [];
  retried: string[] = [];
  removed: string[] = [];
  revealed: string[] = [];
  /** Names given to create(), in order (undefined = the file's). */
  names: (string | undefined)[] = [];
  failCreate: string | null = null;
  where = "C:\\Users\\jakub\\AppData\\Roaming\\Let's dub it!\\projects";
  listeners: ((p: Project) => void)[] = [];
  /** Why the list can't be read. */
  failList: string | null = null;
  async list() { if (this.failList) throw this.failList; return [...this.rows]; }
  /** A linked video's small pictures. */
  frames: LinkFrames | null = null;
  /** Links looked up; "vimeo" isn't a YouTube link, "private" can't be opened. */
  looked: string[] = [];
  async lookLink(text: string) {
    this.looked.push(text);
    if (!/youtu/.test(text)) throw "@not_link";
    if (/private/.test(text)) throw "@yt_gone";
    return { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Space Pirates trailer", lengthMs: 212_000, pictureUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hq.jpg", heights: [2160, 1080, 720, 480, 360], frames: this.frames };
  }
  /** Links made into projects, in order. */
  linked: { part: LinkPart; name: string; hints?: FindHints }[] = [];
  async createFromLink(part: LinkPart, name: string, hints?: FindHints) {
    if (this.failCreate) throw this.failCreate;
    this.linked.push({ part, name, hints });
    const p: Project = { id: `p${this.rows.length + 1}`, name, lengthMs: null, editedMs: Date.now(), state: "downloading", percent: 0 };
    this.rows = [p, ...this.rows];
    return p;
  }
  /** Hints given to create(), in order. */
  hints: (FindHints | undefined)[] = [];
  /** Parts given to create(), in order. */
  parts: (Part | undefined)[] = [];
  /** recut() calls, in order. */
  recuts: { id: string; parts: [number, number][] }[] = [];
  async recut(id: string, parts: [number, number][]) {
    this.recuts.push({ id, parts });
    return this.update(id, { state: "copying", percent: 0 });
  }
  async create(path: string, given?: string, hints?: FindHints, part?: Part) {
    if (this.failCreate) throw this.failCreate;
    this.created.push(path);
    this.parts.push(part);
    this.names.push(given);
    this.hints.push(hints);
    const name = given ?? path.split(/[\\/]/).pop()!.replace(/\.[^.]*$/, "");
    const p: Project = { id: `p${this.created.length}`, name, lengthMs: null, editedMs: Date.now(), state: "copying", percent: 0 };
    this.rows.unshift(p);
    return p;
  }
  stopped: string[] = [];
  async stop(id: string) { this.stopped.push(id); if (this.voicingNow[id]) return; this.update(id, { state: "unfinished", percent: null, error: "Stopped" }); }
  async retry(id: string) { this.retried.push(id); return this.update(id, { state: "copying", percent: 0 }); }
  async remove(id: string) { this.removed.push(id); this.rows = this.rows.filter((r) => r.id !== id); }
  async rename(id: string, name: string) {
    if (!name.trim()) throw "@no_name";
    return this.update(id, { name: name.trim(), editedMs: Date.now() });
  }
  async reveal(id: string) { this.revealed.push(id); }
  /** Project files (DUB-52): exports and imports run until the test calls done/fail. */
  exported: { id: string; path: string }[] = [];
  imported: string[] = [];
  shown: string[] = [];
  pending: { done: () => void; fail: (e: string) => void } | null = null;
  private wait<T>(value: () => T) {
    return new Promise<T>((res, rej) => { this.pending = { done: () => { this.pending = null; res(value()); }, fail: (e) => { this.pending = null; rej(e); } }; });
  }
  exportFile(id: string, path: string) { this.exported.push({ id, path }); return this.wait(() => path); }
  /** Files whose project is already in Projects, by the name it has there. */
  there: Record<string, string> = {};
  importsAgain: boolean[] = [];
  importFile(path: string, again = false) {
    this.imported.push(path);
    this.importsAgain.push(again);
    return this.wait((): { project: Project } | { alreadyThere: string } => {
      if (this.there[path] && !again) return { alreadyThere: this.there[path] };
      const name = path.split(/[\\/]/).pop()!.replace(/\.dubit$/, "");
      const p: Project = { id: `i${this.imported.length}`, name, lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null, characters: 2, lines: 14 };
      this.rows.unshift(p);
      return { project: p };
    });
  }
  openedListeners: ((paths: string[]) => void)[] = [];
  /** Files the app was opened with before Projects asked. */
  openedFirst: string[] = [];
  onOpened(l: (paths: string[]) => void) {
    this.openedListeners.push(l);
    if (this.openedFirst.length) l(this.openedFirst.splice(0));
    return () => { this.openedListeners = this.openedListeners.filter((x) => x !== l); };
  }
  waitingListeners: (() => void)[] = [];
  onFileWaiting(l: () => void) { this.waitingListeners.push(l); return () => { this.waitingListeners = this.waitingListeners.filter((x) => x !== l); }; }
  /** A project file opened from the file manager while the app runs. Like the desktop, which keeps opened
   *  files until Projects asks, a file opened before Projects listens waits for it (DUB-52: the test that
   *  opened one at once lost it on slow CI runners). */
  open(...paths: string[]) {
    if (!this.openedListeners.length) { this.openedFirst.push(...paths); this.waitingListeners.forEach((l) => l()); return; }
    for (const l of this.openedListeners) l(paths);
  }
  showFile(path: string) { this.shown.push(path); }
  private urls = 0;
  async videoUrl(id: string) { return `asset://localhost/${id}/proxy.mp4?v=${++this.urls}`; }
  /** Paths previewed in New project; files named unreadable.* can't be read. */
  previewed: string[] = [];
  async preview(path: string) {
    this.previewed.push(path);
    if (/unreadable\./.test(path)) throw "@unreadable";
    return { lengthMs: this.previewMs, pictureUrl: `asset://localhost/preview.jpg` };
  }
  /** How long previewed videos are, and the times pictures of them were asked for. */
  previewMs = 1_325_000;
  picturesAt: number[] = [];
  async previewAt(_: string, ms: number) { this.picturesAt.push(ms); return `asset://localhost/at-${ms}.jpg`; }
  async pictureUrl(id: string) { return `asset://localhost/${id}/picture.jpg`; }
  /** Each line's original take (DUB-57); `originalsAsked` counts the calls. */
  voices: Record<string, OriginalVoice[]> = {};
  originalsAsked = 0;
  async originals(id: string) { this.originalsAsked++; return this.voices[id] ?? []; }
  /** The background, the character and the other voices of a line (DUB-207): off unless a test sets it. */
  lineSounds?: (id: string, line: string, fromMs: number, toMs: number) => Promise<ArrayBuffer>;
  remade: Record<string, (() => void)[]> = {};
  onOriginals(id: string, l: () => void) { (this.remade[id] ??= []).push(l); return () => { this.remade[id] = this.remade[id].filter((x) => x !== l); }; }
  progressed: Record<string, ((percent: number, step: VoicesStep) => void)[]> = {};
  onVoicesProgress(id: string, l: (percent: number, step: VoicesStep) => void) { (this.progressed[id] ??= []).push(l); return () => { this.progressed[id] = this.progressed[id].filter((x) => x !== l); }; }
  /** Making the voices again has got this far, as the desktop's `voices-progress` event says. */
  voicesAt(id: string, percent: number, step: VoicesStep) { for (const l of this.progressed[id] ?? []) l(percent, step); }
  /** The takes were made again, as the desktop's `voices` event says. */
  remake(id: string) { for (const l of this.remade[id] ?? []) l(); }
  /** Loudness the fake video has: 50 per second. */
  loud = new Uint8Array(0);
  async waveform() { return this.loud; }
  scripts: Record<string, Script> = {};
  /** A Save that changes when or by whom a line is said puts the voices out of date, as on the desktop. Off, so tests
   *  about other things aren't asked about the voices. */
  staleOnSave = false;
  /** Saved scripts, in order. */
  saved: Script[] = [];
  failSave: string | null = null;
  /** Whether the row says its voices are out of date (DUB-102). `voicesAsked` counts the times the editor asked. */
  voicesAsked = 0;
  async needsVoices(id: string) { this.voicesAsked++; return !!this.rows.find((r) => r.id === id)?.needsVoices; }
  /** regenerateVoices() calls, in order; `making` ends the one that runs. */
  madeVoices: string[] = [];
  making: { done: () => void; stop: () => void; fail: (e: string) => void } | null = null;
  /** How far the voices being made are, by project. */
  voicingNow: Record<string, { percent: number; step?: VoicesStep }> = {};
  async voicing(id: string) { return this.voicingNow[id] ?? null; }
  regenerateVoices(id: string) {
    this.madeVoices.push(id);
    this.voicingNow[id] = { percent: 0 };
    return new Promise<void>((done, fail) => {
      this.making = {
        done: () => { this.making = null; delete this.voicingNow[id]; this.update(id, { needsVoices: false }); this.remake(id); done(); },
        stop: () => { this.making = null; delete this.voicingNow[id]; this.remake(id); done(); },
        fail: (e) => { this.making = null; delete this.voicingNow[id]; this.remake(id); fail(e); },
      };
    });
  }
  /** regenerateLines() calls, in order. */
  foundAgain: { id: string; voices: boolean; hints: FindHints }[] = [];
  failFindAgain: string | null = null;
  async regenerateLines(id: string, voices: boolean, hints: FindHints) {
    if (this.failFindAgain) throw this.failFindAgain;
    this.foundAgain.push({ id, voices, hints });
    this.update(id, { state: "finding", step: "sound", percent: 0 });
  }
  async script(id: string) { return structuredClone(this.scripts[id] ?? { characters: [], lines: [] }); }
  async saveScript(id: string, s: Script) {
    if (this.failSave) throw this.failSave;
    const out = structuredClone({ ...s, lines: [...s.lines].sort((a, b) => a.startMs - b.startMs) });
    const spoken = (x?: Script) => JSON.stringify((x?.lines ?? []).map((l) => [l.id, l.startMs, l.endMs, l.character]));
    if (this.staleOnSave && spoken(out) !== spoken(this.scripts[id])) this.rows = this.rows.map((r) => (r.id === id ? { ...r, needsVoices: true } : r));
    this.scripts[id] = out;
    this.saved.push(out);
    this.update(id, { characters: out.characters.length, lines: out.lines.length, editedMs: Date.now() });
    return structuredClone(out);
  }
  subscribe(l: (p: Project) => void) { this.listeners.push(l); return () => { this.listeners = this.listeners.filter((x) => x !== l); }; }
  async folder() { return this.where; }
  async setFolder(path: string) { this.where = path; return path; }
  /** Moves run until the test calls step/done/fail. */
  moving: { path: string; stop: AbortSignal; step: (p: number) => void; done: (left?: boolean) => void; fail: (e: string) => void } | null = null;
  moveFolder(path: string, progress: (percent: number) => void, stop: AbortSignal) {
    return new Promise<{ left: boolean }>((res, rej) => {
      this.moving = { path, stop, step: progress, done: (left = false) => { this.where = path; res({ left }); }, fail: rej };
    });
  }
  /** Sends a progress or finished row, as the desktop's events do. */
  update(id: string, change: Partial<Project>) {
    const p = { ...this.rows.find((r) => r.id === id)!, ...change };
    this.rows = this.rows.map((r) => (r.id === id ? p : r));
    for (const l of this.listeners) l(p);
    return p;
  }
}

export class FakePicker implements PickerPort {
  next: string | null = "C:\\videos\\space-pirates-ep4.mkv";
  nextFolder: string | null = "D:\\Dubbing";
  drags: ((d: FileDrag) => void)[] = [];
  async video() { return this.next; }
  /** What each folder picker was asked for (DUB-58). */
  folderAsks: { title: string; start: string }[] = [];
  async folder(title: string, start: string) { this.folderAsks.push({ title, start }); return this.nextFolder; }
  nextProjectFile: string | null = "D:\\Shared\\Space Pirates.dubit";
  nextSave: string | null = "D:\\Backups\\Space Pirates.dubit";
  /** Names Export project's save dialog was given. */
  saveNames: string[] = [];
  async projectFile() { return this.nextProjectFile; }
  async saveProjectFile(name: string) { this.saveNames.push(name); return this.nextSave; }
  onFileDrag(l: (d: FileDrag) => void) { this.drags.push(l); return () => { this.drags = this.drags.filter((x) => x !== l); }; }
  /** A file dragged in from the file manager. */
  drag(d: FileDrag) { for (const l of this.drags) l(d); }
}

/** Downloads run until the test calls step/finish/fail (or the app calls stop). */
/** Answers still on their way when a test ends never come. */
const answers = new Set<ReturnType<typeof setTimeout>>();
afterEach(() => { answers.forEach(clearTimeout); answers.clear(); });

export class FakeSpeech implements SpeechPort {
  /** Every model file is here. */
  ready = true;
  bytes = 909_855_157;
  /** What is left to download while not ready (all of it unless set). */
  left: number | null = null;
  /** No models here. */
  none() { this.ready = false; }
  /** Some of what Whisper knows, in its order. */
  known = [["en", "English"], ["de", "German"], ["es", "Spanish"], ["pl", "Polish"], ["pt", "Portuguese"], ["ht", "Haitian Creole"], ["yue", "Cantonese"]].map(([code, name]) => ({ code, name }));
  async languages() { return this.known; }
  async findDefaults() { return { onePerson: 55, personMs: 2_000, pauseMs: 1_000, lineMs: 20_000, lineLetters: 120 }; }
  downloads = 0;
  stopped = 0;
  private run: { done: () => void; fail: (e: unknown) => void; progress: Set<(p: SpeechDownload) => void>; now: SpeechDownload; promise: Promise<void> } | null = null;
  /** The files not here while not ready (all five unless set). */
  missing: string[] | null = null;
  static FILES = ["ggml-large-v3-turbo-q5_0.bin", "sherpa-onnx-pyannote-segmentation-3-0/model.onnx", "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx", "UVR-MDX-NET-Voc_FT.onnx", "mossformer2_ss_16k.onnx"];
  /** Answers a little later, as the desktop does, so a test that doesn't wait for it fails every time and not only on
   *  a slow computer. */
  async model() {
    await new Promise((r) => answers.add(setTimeout(r, 40)));
    return { ready: this.ready, bytes: this.bytes, left: this.ready ? 0 : this.left ?? this.bytes, missing: this.ready ? [] : this.missing ?? FakeSpeech.FILES };
  }
  download(progress: (p: SpeechDownload) => void) {
    if (this.run) { this.run.progress.add(progress); return this.run.promise; }
    this.downloads++;
    let done = () => {}, fail: (e: unknown) => void = () => {};
    const promise = new Promise<void>((res, rej) => { done = () => { this.ready = true; res(); }; fail = rej; });
    this.run = { done, fail, progress: new Set([progress]), now: { percent: 0, files: {} }, promise };
    return promise;
  }
  running() { return this.run && this.run.now; }
  /** The download is at `percent`, with each file in `files` at its own. */
  step(percent: number, files: Record<string, number> = {}) {
    const now = this.run!.now = { percent, files: { ...this.run!.now.files, ...files } };
    for (const p of this.run!.progress) p(now);
  }
  finish() { const r = this.run!; this.run = null; r.done(); }
  fail(e: string) { const r = this.run!; this.run = null; r.fail(e); }
  stop() { this.stopped++; if (this.run) this.fail("Stopped"); }
  removed = 0;
  failRemove: string | null = null;
  async remove() {
    if (this.failRemove) throw this.failRemove;
    this.removed++;
    this.ready = false;
  }
}

/** What the editor asked to play alone (DUB-57). */
export class FakeSound implements SoundPort {
  plays: { clips: { url: string; fromMs: number }[]; atMs: number; volume: number }[] = [];
  stops = 0;
  playing = false;
  play(clips: { url: string; fromMs: number }[], atMs: number, volume: number) { this.plays.push({ clips, atMs, volume }); this.playing = true; }
  stop() { this.stops++; this.playing = false; }
  last() { return this.plays[this.plays.length - 1]; }
}

export function desktop(profile: Profile | null = JAKUB) {
  const p = { profile: new FakeProfile(profile), host: new FakeHost(), clipboard: new FakeClipboard(), window: new FakeWindow(), relay: new FakeRelay(), projects: new FakeProjects(), picker: new FakePicker(), speech: new FakeSpeech(), sound: new FakeSound() };
  const platform: Platform = { device: "desktop", ...p };
  return { platform, ...p };
}


export const PLAYER_IDLE: PlayerView = {
  status: "idle", error: null, ended: null, code: "", name: "", me: null, hostAway: false, hostName: null, people: [],
};

export class FakePlayer implements PlayerPort {
  joins: { code: string; name: string; server?: string }[] = [];
  leaves = 0;
  private listeners = new Set<(v: PlayerView) => void>();
  view: PlayerView = PLAYER_IDLE;
  async join(code: string, name: string, server?: string) { this.joins.push({ code, name, server }); this.emit({ status: "connecting", code, name }); }
  /** Clips the host sent (DUB-10) and takes sent back (DUB-12). */
  clipFiles: ClipFile[] = [];
  sent: { line: string; startMs: number; samples: number }[] = [];
  async clips() { return this.clipFiles; }
  async sendTake(line: string, startMs: number, rec: Recording) { this.sent.push({ line, startMs, samples: rec.samples.length }); }
  /** The dubbed video once it is in (DUB-14). */
  files: ResultFiles | null = null;
  savedResult: string[] = [];
  shownFiles: string[] = [];
  async result() { return this.files; }
  /** A browser downloads what it saves; the desktop app says which tab lists it (DUB-66). */
  inBrowser = false;
  /** Why saving fails (DUB-89). */
  saveFails = "";
  async saveResult(): Promise<Saved> {
    if (this.saveFails) throw new Error(this.saveFails);
    this.savedResult.push("zip");
    // The app's session remembers it (DUB-89); a browser can't know it was saved (DUB-120).
    if (!this.inBrowser) this.emit({ downloaded: true });
    const zip = this.files?.zip.name ?? "Dubbed.zip";
    if (this.inBrowser) return { path: zip, name: zip };
    return { path: `D:\\Videos\\Let's dub it!\\${zip.replace(/\.zip$/, "")}`, name: "Space Pirates", tab: "Library" };
  }
  /** Tries to keep a dubbed video there was no room for (DUB-157); with no room still, nothing changes. */
  keeps = 0;
  room = false;
  async keepResult() { this.keeps++; if (this.room) this.emit({ resultNotKept: null }); }
  /** The project file asked for and saved (DUB-55). */
  projectWants = 0;
  savedProject: string[] = [];
  async wantProject() { this.projectWants++; }
  /** The project was in Projects before (DUB-66). */
  projectThere = false;
  async saveProject(): Promise<Saved> {
    const n = this.view.projectFile?.name ?? "Project.dubit";
    if (this.saveFails) throw new Error(this.saveFails);
    this.savedProject.push(n);
    if (this.view.projectFile && !this.inBrowser) this.emit({ projectFile: { ...this.view.projectFile, downloaded: true } });
    if (this.inBrowser) return { path: n, name: n };
    return { path: "D:\\Projects\\p-1", name: n.replace(/\.dubit$/, ""), tab: "Projects", already: this.projectThere || undefined };
  }
  showFile(path: string) { this.shownFiles.push(path); }
  async leave() { this.leaves++; this.emit({ status: "idle" }); }
  /** Names asked for in the lobby (DUB-36). */
  renames: string[] = [];
  async rename(name: string) { this.renames.push(name); }
  /** What the host was told (DUB-49): in the lobby, or on Progress, Record or Result. */
  inLobby: boolean[] = [];
  setInLobby(here: boolean) { this.inLobby.push(here); }
  /** Record open or not, as the host is told, with how many takes went before (DUB-213). */
  atRecord: [boolean, number][] = [];
  setAtRecord(on: boolean) { this.atRecord.push([on, this.sent.length]); }
  /** A line being recorded, as the host is told, and how often the clips were asked for again (DUB-219). */
  taking: boolean[] = [];
  setTaking(on: boolean) { if (this.taking.at(-1) !== on) this.taking.push(on); }
  clipWants = 0;
  async wantClips() { this.clipWants++; this.emit({ clipsNotKept: null }); }
  subscribe(cb: (v: PlayerView) => void) {
    this.listeners.add(cb);
    cb(this.view);
    return () => this.listeners.delete(cb);
  }
  emit(v: Partial<PlayerView>) {
    this.view = { ...this.view, ...v };
    for (const cb of this.listeners) cb(this.view);
  }
}

/** The countdown's beeps (DUB-143): what was asked for, in order. */
export class FakeBeep implements BeepPort {
  calls: string[] = [];
  ready() { this.calls.push("ready"); }
  beep() { this.calls.push("beep"); }
  stop() { this.calls.push("stop"); }
  get beeps() { return this.calls.filter((c) => c === "beep").length; }
}

export class FakeMic implements MicPort {
  constructor(public state: MicState = "allowed", public list: MicDevice[] = [{ id: "usb", label: "USB headset microphone" }, { id: "built-in", label: "Built-in microphone" }]) {}
  browser?: Browser;
  level: ((l: number, peak: number) => void) | null = null;
  opened: (string | null)[] = [];
  async open(deviceId: string | null, onLevel: (l: number, peak: number) => void) {
    this.opened.push(deviceId);
    this.level = onLevel;
    return this.state;
  }
  async devices() { return this.state === "allowed" ? this.list : []; }
  changed = new Set<() => void>();
  onDevices(changed: () => void) { this.changed.add(changed); return () => { this.changed.delete(changed); }; }
  /** One is plugged in or out: these are the ones there now. */
  plug(list: MicDevice[]) { this.list = list; for (const c of this.changed) c(); }
  close() { this.level = null; this.monitoring = false; this.held = false; }
  /** Kept on without focus (DUB-92). */
  held = false;
  /** Set while it is still turning on. */
  turning: Promise<MicState> | null = null;
  hold(on: boolean) { this.held = on; return this.turning; }
  sparing = false;
  onlyInUse(on: boolean) { this.sparing = on; }
  recording = false;
  /** Test mic's recording: whether it plays, where it is (0 to 1), its length, and whether playing is refused. */
  playing = false;
  position = 0;
  seconds = 3;
  /** No sound comes in (DUB-222). */
  silent = false;
  refuse = false;
  /** Ends the playback. */
  ended: (() => void) | null = null;
  monitoring = false;
  /** Since when each recording was asked for, and when the one handed out began; not known unless a test says (DUB-213). */
  since: (number | undefined)[] = [];
  fromMs?: number;
  startRecording(since?: number) { this.recording = true; this.since.push(since); }
  async stopRecording() {
    this.recording = false;
    return {
      seconds: this.seconds,
      silent: this.silent,
      play: async (onEnd: () => void) => { if (this.refuse) throw new DOMException("no", "NotAllowedError"); this.playing = true; this.ended = () => { this.playing = false; onEnd(); }; },
      pause: () => { this.playing = false; },
      position: () => this.position,
    };
  }
  monitor(on: boolean) { this.monitoring = on; }
  /** Takes handed out by stopTake. */
  takes = 0;
  takeS = 3;
  /** The loudest sample of a take; 0 is a muted microphone. */
  loud = 0.2;
  async stopTake(): Promise<Recording> {
    this.recording = this.held = false;
    this.takes++;
    return { rate: 48_000, samples: new Float32Array(48_000 * this.takeS).fill(this.loud), fromMs: this.fromMs };
  }
}

/** Takes in memory, with the core's rules: lines in time order, a retake waits to be kept again,
 *  keeping takes the later flag away. `lines` is each project's lines (id, start, end). */
export class FakeTakes implements TakesPort {
  lines: Record<string, { id: string; startMs: number; endMs: number }[]> = {};
  rows: Record<string, Record<string, { state: TakeState; startMs: number | null; offsetMs: number; flag: boolean; normalized?: boolean; number: number | null; previous: PreviousTake[] }>> = {};
  calls: string[] = [];
  failSave = false;
  private row(p: string, l: string) {
    this.rows[p] ??= {};
    return (this.rows[p][l] ??= { state: "todo", startMs: null, offsetMs: 0, flag: false, number: null, previous: [] });
  }
  private view(p: string): LineTake[] {
    return [...(this.lines[p] ?? [])].sort((a, b) => a.startMs - b.startMs).map((l) => {
      const r = this.row(p, l.id);
      const state: TakeState = r.state === "kept" || r.state === "moved" ? r.state : r.flag ? "later" : r.state;
      return { line: l.id, state, startMs: r.startMs, offsetMs: r.offsetMs, normalized: r.normalized, number: r.number, previous: r.previous };
    });
  }
  /** Sets a line's state as if it had been saved earlier. */
  seed(p: string, l: string, state: TakeState, startMs: number | null = null, offsetMs = 0) {
    Object.assign(this.row(p, l), { state: state === "later" ? "todo" : state, startMs, offsetMs, flag: state === "later", number: startMs == null ? null : 1 });
  }
  async list(p: string) { this.calls.push("list"); return this.view(p); }
  /** Starts a game: no takes, nothing left for later (DUB-29). */
  async start(p: string) { this.calls.push("start"); this.rows = { [p]: {} }; for (const l of this.recorded) this.seed(p, l, "kept", 5_000); }
  /** Lines that have a take as soon as a game starts. */
  recorded: string[] = [];
  /** Ends it: its takes go (DUB-79). */
  async end() { this.calls.push("end"); this.rows = {}; }
  /** A game a crash left (DUB-151). */
  leftGame: { id: string; project: string; name: string; ended: boolean } | null = null;
  leftCalls: string[] = [];
  stages: [boolean, string | null][] = [];
  async left() { return this.leftGame; }
  async goOn(id: string) { this.leftCalls.push(`open ${id}`); return this.leftGame!.ended; }
  async drop(id: string) { this.leftCalls.push(`drop ${id}`); }
  async stage(ended: boolean, exported: string | null) { this.stages.push([ended, exported]); }
  /** A recorded line's loudness, 50 a second (DUB-26). */
  async waveform(p: string, l: string, _number: number) { this.calls.push(`waveform ${l}`); return new Uint8Array(200).fill(this.row(p, l).startMs == null ? 0 : 180); }
  saved: { line: string; startMs: number; recording: Recording; normalize?: boolean }[] = [];
  async save(p: string, l: string, startMs: number, recording: Recording, normalize?: boolean) {
    this.calls.push(`save ${l}`);
    if (this.failSave) throw "@disk_full";
    this.saved.push({ line: l, startMs, recording, normalize });
    const r = this.row(p, l);
    this.demote(r);
    Object.assign(r, { state: "recorded", startMs, offsetMs: 0, normalized: normalize !== false, number: Math.max(0, ...r.previous.map((t) => t.number)) + 1 });
    return this.view(p);
  }
  private demote(r: { startMs: number | null; offsetMs: number; number: number | null; previous: PreviousTake[] }) {
    if (r.number != null) r.previous = [...r.previous, { number: r.number, startMs: r.startMs!, offsetMs: r.offsetMs }].sort((a, b) => b.number - a.number);
  }
  /** Goes back to a previous take (DUB-93). */
  async use(p: string, l: string, number: number) {
    this.calls.push(`use ${l} ${number}`);
    const r = this.row(p, l);
    const t = r.previous.find((x) => x.number === number)!;
    r.previous = r.previous.filter((x) => x !== t);
    this.demote(r);
    Object.assign(r, { ...t, state: "recorded" });
    return this.view(p);
  }
  /** Retake takes the current one away (DUB-185). */
  async clear(p: string, l: string) {
    this.calls.push(`clear ${l}`);
    const r = this.row(p, l);
    this.demote(r);
    Object.assign(r, { state: "todo", startMs: null, offsetMs: 0, number: null, flag: false });
    return this.view(p);
  }
  /** Normalize loudness on or off (DUB-64). */
  async normalize(p: string, l: string, on: boolean) {
    this.calls.push(`normalize ${l} ${on}`);
    this.row(p, l).normalized = on;
    return this.view(p);
  }
  async keep(p: string, l: string) {
    this.calls.push(`keep ${l}`);
    Object.assign(this.row(p, l), { state: "kept", flag: false });
    return this.view(p);
  }
  async move(p: string, l: string, offsetMs: number) {
    this.calls.push(`move ${l} ${offsetMs}`);
    this.row(p, l).offsetMs = offsetMs;
    return this.view(p);
  }
  async later(p: string, l: string, on: boolean) {
    this.calls.push(`later ${l} ${on}`);
    this.row(p, l).flag = on;
    return this.view(p);
  }
  async audioUrl(p: string, l: string, number: number) { return `take://${p}/${l}/${number}`; }
}

export class MemoryNames implements NameStore {
  constructor(public name = "") {}
  load() { return this.name; }
  save(n: string) { this.name = n; }
}

export class MemoryMicChoice implements MicChoice {
  constructor(public id: string | null = null, public called: string | null = null) {}
  load() { return this.id; }
  name() { return this.called; }
  save(id: string | null, name?: string) { this.id = id; this.called = name ?? null; }
}

/** A browser player opening the join link (or the start page when code is undefined). */
export function browser(code?: string, lastName = "") {
  const p = { player: Object.assign(new FakePlayer(), { inBrowser: true }), mic: Object.assign(new FakeMic(), { browser: "other" as Browser }), clipboard: new FakeClipboard(), names: new MemoryNames(lastName), micChoice: new MemoryMicChoice(), relay: new FakeRelay() };
  const platform: Platform = { device: "browser", joinCode: code, relayUrl: "ws://party.test/relay", ...p };
  return { platform, ...p };
}

/** The desktop app with player and mic ports too. */
export function desktopPlayer(profile: Profile | null = JAKUB) {
  const d = desktop(profile);
  const player = new FakePlayer();
  const mic = new FakeMic();
  const micChoice = new MemoryMicChoice();
  const platform: Platform = { ...d.platform, player, mic, micChoice };
  return { ...d, platform, player, mic, micChoice };
}

/** Where to host, remembered (DUB-22). */
export class FakeHostingChoice implements HostingChoice {
  saved: Hosting[] = [];
  constructor(public current: Hosting | null = null) {}
  load() { return this.current; }
  save(h: Hosting) { this.saved.push(h); this.current = h; }
}

/** The local server on this computer (DUB-22). */
export class FakeLocalServer implements LocalServerPort {
  state: ServerStatus = { running: false, port: 6767, here: "192.168.1.20", people: [] };
  started: number[] = [];
  stops = 0;
  disconnected: number[] = [];
  /** The next start fails with this. */
  failStart: string | null = null;
  lines: LogLine[] = [];
  async status() { return this.state; }
  /** Whether each start served the web app too (DUB-31). */
  webs: boolean[] = [];
  async start(port: number, web = false) {
    // As the app's: one that runs already stays as it is.
    if (this.state.running) return this.state;
    this.started.push(port);
    this.webs.push(web);
    if (this.failStart) { const e = this.failStart; this.failStart = null; throw e; }
    this.state = { ...this.state, running: true, port, web };
    return this.state;
  }
  /** What the password question was asked with, and whether it was given. */
  allows: string[] = [];
  password = true;
  async allow(prompt: string) {
    this.allows.push(prompt);
    if (this.password) this.state = { ...this.state, blocked: null };
    return this.state;
  }
  async stop() { this.stops++; this.state = { ...this.state, running: false, people: [] }; }
  async disconnect(id: number) { this.disconnected.push(id); this.state = { ...this.state, people: this.state.people.filter((p) => p.id !== id) }; }
  async logs() { return this.lines; }
  async clearLogs() { this.lines = []; }
}

export function hostingDesktop(profile: Profile | null = JAKUB, choice: Hosting | null = null) {
  const d = desktop(profile);
  const extra = { hosting: new FakeHostingChoice(choice), server: new FakeLocalServer(), defaultRelay: async () => "wss://relay.example.net/relay", defaultWeb: async () => "https://relay.example.net" };
  return { ...d, ...extra, platform: { ...d.platform, ...extra } as Platform };
}

/** The party server last joined through, remembered (DUB-24). */
export class MemoryJoinServer {
  saved: string[] = [];
  constructor(public current: string | null = null) {}
  load() { return this.current; }
  save(v: string) { this.saved.push(v); this.current = v; }
}

/** A desktop player with a remembered party server and the build's default relay (DUB-24). */
export function desktopJoiner(o: { saved?: string | null; profile?: Profile; online?: string } = {}) {
  const d = desktopPlayer(o.profile ?? { ...JAKUB, relayUrl: "" });
  const joinServer = new MemoryJoinServer(o.saved ?? null);
  const platform: Platform = { ...d.platform, joinServer, defaultRelay: o.online === undefined ? undefined : async () => o.online! };
  return { ...d, platform, joinServer };
}

const MB = 1024 * 1024;
/** Export (DUB-13): sizes and names as the desktop works them out; runs report progress then the folder made. */
export class FakeExport implements ExportPort {
  infoOf: ExportInfo = {
    folder: "C:\\Users\\Jakub\\Videos\\Let's dub it!", name: "Space Pirates 2026-12-16", project: "Space Pirates",
    voices: ["Vela, Ola", "Bolt, Jakub"], originalLines: 2,
    characters: [{ id: "v", name: "Vela", muted: false }, { id: "b", name: "Bolt", muted: false }], split: false,
    sizes: { video: 812 * MB, subtitles: 28 * 1024, voices: 64 * MB, original: 1.2 * 1024 * MB },
  };
  runs: { project: string; options: ExportOptions }[] = [];
  shown: string[] = [];
  progress: ((p: number) => void) | null = null;
  /** Says which step of the export is running (DUB-56). */
  step: ((step: "split" | "voices" | "mix", percent: number) => void) | null = null;
  finish: ((folder: string) => void) | null = null;
  /** Whether the players are being sent it (DUB-119). */
  sent: boolean | null = true;
  /** Why not, and the times it was sent again (DUB-220). */
  notSent: string | null = null;
  sendsAgain: string[] = [];
  async send(_project: string, folder: string) { this.sendsAgain.push(folder); return { folder, sent: this.sent, notSent: this.notSent }; }
  /** Whether Library has it (DUB-222). */
  listed?: boolean;
  fail: ((e: Error) => void) | null = null;
  async info() { return structuredClone(this.infoOf); }
  /** The exported video to watch (DUB-31). */
  previewOf: string | null = null;
  previewed: string[] = [];
  async preview(folder: string) { this.previewed.push(folder); return this.previewOf && `${this.previewOf}?v=${this.previewed.length}`; }
  run(project: string, options: ExportOptions, onProgress: (p: number) => void, onStep?: (step: "split" | "voices" | "mix", percent: number) => void) {
    this.runs.push({ project, options });
    this.progress = onProgress;
    this.step = onStep ?? null;
    return new Promise<import("../../../client/ui/src/ports").Exported>((ok, no) => { this.finish = (folder) => ok({ folder, sent: this.sent, notSent: this.notSent, listed: this.listed }); this.fail = no; });
  }
  show(path: string) { this.shown.push(path); }
  /** The exported subtitles, and presses of Stop; the test ends the run with fail("Stopped"), as the app does (DUB-167). */
  subtitlesOf: string | null = null;
  async subtitles() { return this.subtitlesOf; }
  stops = 0;
  stop() { this.stops++; }
}

/** Dubbed videos (DUB-29): the exports made on this computer, newest first. */
export class FakeVideos implements VideosPort {
  rows: DubbedVideo[] = [];
  shown: string[] = [];
  /** Why the list can't be read. */
  failList: string | null = null;
  async list() { if (this.failList) throw this.failList; return structuredClone(this.rows); }
  /** Why the last one can't be shown. */
  failShow: string | null = null;
  async show(path: string) { if (this.failShow) throw this.failShow; this.shown.push(path); }
  /** The videos to play, by folder; one that isn't here is gone (DUB-80). */
  urls: Record<string, string> = {};
  async url(folder: string) { return this.urls[folder] ?? null; }
  /** The videos' subtitles, by folder. */
  subs: Record<string, string> = {};
  async subtitles(folder: string) { return this.subs[folder] ?? null; }
  removed: string[] = [];
  renamed: [string, string][] = [];
  async rename(folder: string, name: string) { this.renamed.push([folder, name]); this.rows = this.rows.map((v) => (v.folder === folder ? { ...v, project: name } : v)); }
  async remove(folder: string) { this.removed.push(folder); this.rows = this.rows.filter((v) => v.folder !== folder); }
  /** The Library folder (DUB-59). */
  where = "C:\\Users\\jakub\\Videos\\Let's dub it!";
  async folder() { return this.where; }
  async setFolder(path: string) { this.where = path; return path; }
  /** Moves run until the test calls step/done/fail. */
  moving: { path: string; stop: AbortSignal; step: (p: number) => void; done: (left?: boolean, moved?: [string, string][]) => void; fail: (e: string) => void } | null = null;
  moveFolder(path: string, progress: (percent: number) => void, stop: AbortSignal) {
    return new Promise<{ left: boolean; moved?: [string, string][] }>((res, rej) => {
      this.moving = { path, stop, step: progress, done: (left = false, moved) => { this.where = path; res({ left, moved }); }, fail: rej };
    });
  }
}

/** The desktop app with everything Play needs (DUB-36): hosting, joining, the local server and a mic. */
export function playDesktop(o: { profile?: Profile; choice?: Hosting | null; saved?: string | null } = {}) {
  const h = hostingDesktop(o.profile ?? JAKUB, o.choice ?? null);
  const player = new FakePlayer();
  const mic = new FakeMic();
  const micChoice = new MemoryMicChoice();
  const joinServer = new MemoryJoinServer(o.saved ?? null);
  const takes = new FakeTakes();
  const platform: Platform = { ...h.platform, player, mic, micChoice, joinServer, takes };
  return { ...h, platform, player, mic, micChoice, joinServer, takes };
}

/** In-app updates (DUB-37): what the release offers, and installs that report progress then succeed or fail. */
export class FakeUpdates {
  checks = 0;
  installs = 0;
  /** Release pages opened in the browser (Jakub, 19 Dec: "install it from *this* link"). */
  pagesOpened = 0;
  openPage() { this.pagesOpened++; }
  private run: { progress: (p: number) => void; done: () => void; fail: (e: string) => void } | null = null;
  constructor(public offer: { version: string; current: string; page?: string; news?: string } | null | "fail" = { version: "0.1.58", current: "0.1.52", page: "https://github.com/thezlodziej/letsdubit/releases/tag/desktop-dev" }) {}
  async check() {
    this.checks++;
    if (this.offer === "fail") throw "Could not fetch a valid release JSON from the remote";
    return this.offer;
  }
  install(progress: (p: number) => void) {
    this.installs++;
    return new Promise<void>((done, fail) => { this.run = { progress, done, fail }; });
  }
  step(percent: number) { this.run!.progress(percent); }
  finish() { this.run!.done(); }
  fail(e: string) { this.run!.fail(e); }
}

export function updatingDesktop(offer?: ConstructorParameters<typeof FakeUpdates>[0]) {
  const d = hostingDesktop();
  const updates = new FakeUpdates(offer);
  return { ...d, updates, platform: { ...d.platform, updates } as Platform };
}
