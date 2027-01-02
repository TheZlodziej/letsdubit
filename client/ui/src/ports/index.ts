// What the UI needs from the platform. Features use only these types;
// adapters/ implement them (Tauri on desktop, browser APIs on the web).

export type Theme = "system" | "light" | "dark";
export type Device = "desktop" | "browser";

/** The colours changed in Settings for one theme, as #RRGGBB; one left out stays the default's (DUB-81). */
export interface Colours { accent?: string; background?: string; panels?: string; text?: string }
export interface ThemeColours { light: Colours; dark: Colours }

export interface Profile {
  name: string;
  relayUrl: string;
  /** Where browser players open the join page; "" = the relay's server when it ends in /relay. */
  webUrl: string;
  theme: Theme;
  colours: ThemeColours;
  /** Made on first launch, e.g. "dp-7f3a-91c2-e04b". */
  installId: string;
}

export interface ProfileDraft {
  name: string;
  relayUrl: string;
  webUrl: string;
  theme: Theme;
  colours: ThemeColours;
}

export interface ProfilePort {
  /** null on first launch. */
  load(): Promise<Profile | null>;
  /** Checks and saves; rejects with a message if the fields are wrong. */
  save(draft: ProfileDraft): Promise<Profile>;
  /** Settings, Regenerate: a fresh computer ID. */
  newComputerId(): Promise<Profile>;
}

type LobbyStatus = "idle" | "connecting" | "open" | "reconnecting" | "unreachable" | "closed" | "taken" | "outdated" | "too_many" | "server_full";

/** Someone in a lobby other than the host. */
export interface Player {
  peer: number;
  name: string;
  device: Device;
  connected: boolean;
  /** False while on Progress, Record or Result (DUB-49); left out while in the lobby. */
  inLobby?: boolean;
}

export interface LobbyView {
  status: LobbyStatus;
  /** As players see it: "KXR-428". */
  code: string | null;
  joinLink: string | null;
  players: Player[];
  /** Everyone the host has removed from this party, by peer: they didn't leave (DUB-193). */
  removed?: number[];
  /** Who plays each character of the picked project (DUB-9). */
  cast?: { id: string; part: CastPart; clips?: ClipCount; kept?: number; takes?: number;
    /** Lines that would keep the original voice if the game ended now (DUB-148). */
    missing?: number;
    /** Who had it in this recording and left (DUB-220). */
    left?: string | null }[];
  /** Who played whom in the game that is recorded, or was last: also who left since (DUB-127). */
  played?: Role[];
  /** Recording has started (DUB-12). */
  recording?: boolean;
  /** The host's name in the party, and a new one the server refused (DUB-36). */
  name?: string;
  renameError?: NameError | null;
  /** Players can save the project (DUB-55). */
  projectOffered?: boolean;
  /** There was no room for the last take on this computer (DUB-148). */
  diskFull?: boolean;
  /** Whether every player there has the dubbed video; null while there is none, or nobody to get it (DUB-157). */
  resultSent?: boolean | null;
  /** Players who don't have all of the dubbed video yet, and how much of it they have (DUB-219). */
  getting?: { peer: number; percent: number }[];
  /** Players whose kept takes are on their way, and how many (DUB-219). */
  sending?: { peer: number; takes: number }[];
  /** Players who are recording a line right now, by peer (DUB-219). */
  taking?: number[];
  /** The last export couldn't be sent to them (DUB-220). */
  resultFailed?: boolean;
  /** The server closes the lobby in this many seconds unless a game starts; 0: it closed it for that (DUB-196). */
  closesIn?: number | null;
}

/** Why a new name in the lobby was refused (DUB-36): the same words as a refused join. */
export type NameError = "name_taken" | "name_invalid";

/** Who voices a character (DUB-9). Players are named, so a rejoin keeps them. */
export type CastPart = { kind: "host" } | { kind: "player"; name: string } | { kind: "original" };

/** Clips of a character's lines sent to its player (DUB-10). */
export interface ClipCount { sent: number; failed: number; total: number; /** Some failed because the player's disk is full (DUB-219). */ diskFull?: boolean }

/** A project's character as the host session needs it. */
export interface CastCharacter { id: string; name: string; colour: string; lines: number }

/** A character as players see it; playedBy is a name, or null for nobody or the original voice. */
export interface Role { name: string; colour: string; lines: number; playedBy: string | null; kept?: number; takes?: number;
  /** Who had it in this recording and left (DUB-220). */
  left?: string | null }

/** A clip the host sent: its line, where the line starts in it, and where to play it from (DUB-10). The line's
 * `character` is the character's name, as roles name it. */
export interface ClipFile { line: { id: string; character: string; startMs: number; endMs: number; text: string }; leadMs: number; url: string;
  /** How loud the line's character is in it, 50 bytes a second; empty when the host has no separate voices, missing from
   *  an older host (DUB-128). */
  voice?: number[] | null }

/** The host's lobby (desktop only). */
export interface HostPort {
  /** Host a party on this relay (the local server or the Online one); also Try again and Host a new party. */
  start(relayUrl: string): Promise<void>;
  /** Removes a player from the party. */
  remove(peer: number): Promise<void>;
  /** The picked project's characters; parts already given stay (DUB-9). The
   * project's lines are what clips are made of (DUB-10). */
  setCast?(cast: CastCharacter[], project?: string): Promise<void>;
  /** Gives a character to someone (DUB-9). */
  assign?(id: string, part: CastPart): Promise<void>;
  /** Recording starts for everyone (DUB-12). */
  startRecording?(): Promise<void>;
  /** Recording ends for everyone: the host left Record (DUB-26). */
  endRecording?(): Promise<void>;
  /** The host left the game before its end: recording stops and everyone goes back to the lobby (DUB-62). */
  cancelGame?(): Promise<void>;
  /** Tells the players whether the host is in the lobby, or in a game or on its result (DUB-138). */
  setInLobby?(here: boolean): void;
  /** The party the app left open when it crashed, with its project and whether this app was its server (DUB-151); null
   *  when there is none (DUB-148).
   *  `reopen` goes on with it and says how far its game was, `closeLeft` ends it for its players. */
  leftOpen?(): Promise<LeftParty | null>;
  reopen?(): Promise<Reopened>;
  closeLeft?(): Promise<void>;
  /** Leaves the party; nobody was in it (DUB-25). */
  leave?(): Promise<void>;
  /** A new name in the party and for the next one (DUB-36). */
  rename?(name: string): Promise<void>;
  /** Players can (or can't) save the party's project; allowing it packs the project first (DUB-55). */
  offerProject?(on: boolean): Promise<void>;
  /** Calls back now and on every change; returns an unsubscribe function. */
  subscribe(listener: (view: LobbyView) => void): () => void;
}

/** The desktop window's controls. */
export interface WindowPort {
  minimise(): void;
  toggleMaximise(): void;
  close(): void;
  /** Until the returned function is called, the system's ways to close the window (Alt+F4, the taskbar, a Mac's button
   *  and ⌘W) ask instead of closing; `close` still closes (DUB-114). */
  holdClose(ask: () => void): () => void;
  /** Whether it's maximised, now and each time that changes, until the returned function is called (DUB-217). */
  onMaximised?(heard: (maximised: boolean) => void): () => void;
  /** macOS: the system draws close, minimise and zoom over the app's top left corner, so the app draws none (DUB-91). */
  system?: true;
}

export interface ClipboardPort {
  write(text: string): Promise<void>;
  /** The text on the clipboard; rejects when the system won't give it. */
  read?(): Promise<string>;
}

export type PlayerStatus = "idle" | "connecting" | "joined" | "reconnecting" | "unreachable" | "refused" | "ended";
export type JoinError = "name_taken" | "name_invalid" | "no_such_lobby" | "lobby_full" | "removed" | "outdated" | "too_many" | "not_encrypted";
export type NotKept = "disk_full" | "other";
/** `host_lost`: the host was away for too long. `server_lost`: the server has no such party after the connection to it was
 *  lost. `replaced`: another tab or device has this player's place (DUB-220). */
export type EndReason = "lobby_closed" | "host_lost" | "server_lost" | "replaced" | "kicked";

/** A player's side of a lobby. */
export interface PlayerView {
  status: PlayerStatus;
  /** Set when status is "refused", and "not_encrypted" when it is "unreachable" for that (desktop, DUB-164). */
  error: JoinError | null;
  /** Set when status is "ended". */
  ended: EndReason | null;
  /** "KXR-428". */
  code: string;
  name: string;
  /** This player's peer id once joined. */
  me: number | null;
  hostAway: boolean;
  hostName: string | null;
  /** Everyone but the host, this player included. */
  people: Player[];
  /** Everyone the host has removed from the party, by peer; an older host doesn't say (DUB-193). */
  removed?: number[];
  /** Every character and who plays it (DUB-9). */
  roles?: Role[];
  /** My characters with a take the host doesn't have yet, by name (DUB-220). */
  sending?: string[];
  /** Who played whom in the game that ended, until the next one starts (DUB-127); an older host doesn't say. */
  played?: Role[];
  /** Clips downloaded, per character name (DUB-10). */
  clips?: { character: string; count: number }[];
  /** Why some clips that came couldn't be kept: `wantClips` asks for them again (DUB-219). */
  clipsNotKept?: NotKept | null;
  /** My lines the host had a kept take of when I (re)joined the game, by id (DUB-123). */
  kept?: string[];
  /** Which game the host is in; null until it said so. It names the game's takes in the TakeShelf (DUB-123). */
  game?: number | null;
  /** My lines with a take the host doesn't have yet, by id (DUB-123). */
  unsent?: string[];
  /** My lines whose take the host couldn't save, by id, and whether the host's disk is full (DUB-148); an older host
   *  doesn't say. */
  lost?: string[];
  /** What those lines say, in the same order (DUB-220). */
  lostTexts?: string[];
  hostDiskFull?: boolean;
  /** The host started recording (DUB-12). */
  recording?: boolean;
  /** The host cancelled the last game: back to the lobby, no Result (DUB-62). */
  cancelled?: boolean;
  /** False while the host is on Progress, Record or Result (DUB-138); an older host doesn't say. */
  hostInLobby?: boolean;
  /** The dubbed video on its way: pieces in, of how many (DUB-14). */
  result?: { got: number; of: number } | null;
  /** All of it came, but it couldn't be kept on this computer: `keepResult` tries again (DUB-157). */
  resultNotKept?: NotKept | null;
  /** The host took the last one back and exports again, or couldn't send it (DUB-220). */
  exportingAgain?: boolean;
  resultFailed?: boolean;
  /** This player saved that dubbed video already; a new export can be saved again (DUB-89). */
  downloaded?: boolean;
  /** The host's project, "" until one is picked; a new name the server refused (DUB-36). */
  project?: string;
  /** The id that project goes by in every copy of it: `Project.origin` of this player's own (DUB-219). */
  origin?: string;
  renameError?: NameError | null;
  /** The project file the host lets players save (DUB-55): pieces in while it comes, saved once kept,
   * downloaded once this player saved it (DUB-89). */
  projectFile?: { name: string; size: number; getting: { got: number; of: number } | null; saved: boolean;
    /** It was on its way when this player's connection was lost (DUB-220). */
    cut?: boolean;
    /** All of it came, but it couldn't be kept: `wantProject` asks for it again (DUB-157). */
    notKept?: NotKept | null; downloaded?: boolean } | null;
  /** The server closes the lobby in this many seconds unless a game starts; 0: it closed it for that (DUB-196). */
  closesIn?: number | null;
}

/** The dubbed video and its subtitles, as the player has them (DUB-14); sizes in bytes. */
/** What the host sent: the dubbed video to watch, if the export had it, and the whole export zipped (Jakub, 17 Dec 22:14). */
export interface ResultFiles { video: string | null; subtitles: string; zip: { name: string; size: number } }

/** Joining a lobby as a player (desktop and browser). */
export interface PlayerPort {
  /** `server`: the party server's address (desktop, DUB-24); the browser's page knows its own. */
  join(code: string, name: string, server?: string): Promise<void>;
  leave(): Promise<void>;
  /** A new name in the party (DUB-36). */
  rename?(name: string): Promise<void>;
  /** Tells the host whether this player is in the lobby, or still in a game (DUB-49). */
  setInLobby?(here: boolean): void;
  /** Record is open, or it was left and its last take is kept: the host waits for that one when recording ends (DUB-213). */
  setAtRecord?(on: boolean): void;
  /** A line is being recorded, or no longer: the host sees who is before ending the recording (DUB-219). */
  setTaking?(on: boolean): void;
  /** Asks the host for the clips that couldn't be kept (DUB-219). */
  wantClips?(): Promise<void>;
  /** The clips the host sent this party (DUB-10). */
  clips?(): Promise<ClipFile[]>;
  /** Sends a kept take to the host; it starts at `startMs` in the video (DUB-12). */
  /** `normalize` (on unless false): the host turns it to the loudness of the voice it replaces (DUB-64). */
  sendTake?(line: string, startMs: number, recording: Recording, tries?: number, normalize?: boolean): Promise<void>;
  /** The dubbed video the host sent, once it is all in (DUB-14). */
  result?(): Promise<ResultFiles | null>;
  /** Saves the host's export: the desktop app unzips it into the Library folder and lists it in Library (DUB-66),
   * a browser downloads the zip. */
  saveResult?(): Promise<Saved>;
  /** Tries again to keep a dubbed video there was no room for (DUB-157). */
  keepResult?(): Promise<void>;
  /** Asks the host for the project file (DUB-55); `projectFile.saved` says when it's in. */
  wantProject?(): Promise<void>;
  /** Saves the party's project: the desktop app adds it to Projects (DUB-66), a browser downloads the project file. */
  saveProject?(): Promise<Saved>;
  /** Opens the file manager at a file. */
  showFile?(path: string): void;
  /** Calls back now and on every change; returns an unsubscribe function. */
  subscribe(listener: (view: PlayerView) => void): () => void;
}

/** What a player saved (DUB-66): the file or folder, its name, and the tab that lists it (none in a browser, which
 * downloads it). `already`: it was in Projects before, so nothing was added. */
export interface Saved {
  path: string;
  name: string;
  tab?: "Library" | "Projects";
  already?: boolean;
}

/** "unsupported": this browser gives pages no microphone, as one inside a chat app can. */
export type MicState = "allowed" | "blocked" | "missing" | "unsupported";

export interface MicDevice {
  id: string;
  label: string;
}

/** Browsers that allow a blocked microphone each in their own way (DUB-129). */
export type Browser = "safari" | "firefox" | "other";

export interface MicPort {
  /** The browser the page is in, which blocks a microphone by itself; none in the desktop app (DUB-129). */
  browser?: Browser;
  /** Opens a mic (null: the default one) and reports its level, 0 to 1, until close. `peak` is the loudest sample
   * since the last report, 0 to 1: what a take's waveform shows, so the live one matches it (Jakub, 20 Dec).
   * Another mic may be open: this one takes its place, and Hear yourself goes on if it was on.
   * A picked mic that isn't there gives the default one. One that goes away is opened again, or the default one, and so
   * is the first to be plugged in when there was none: `onBack` hears the state (DUB-123).
   * The mic is let go while the app isn't focused, and answers once it is (DUB-92): `onBack` hears its state each time
   * it comes back. */
  open(deviceId: string | null, onLevel: (level: number, peak: number) => void, onBack?: (state: MicState) => void): Promise<MicState>;
  /** A take is on its way: keeps the mic on without focus, until the take ends, close, or hold(false) (DUB-92).
   * null: it is on already. Else answers once it is, or with why it isn't. */
  hold(on: boolean): Promise<MicState> | null;
  /** On a phone (DUB-197): the mic is on only for a recording and Hear yourself, else the phone plays everything as in a
   * call, through its small speaker. `open` turns it on just once, to ask for it, and `onLevel` is silent meanwhile. */
  onlyInUse(on: boolean): void;
  /** The microphone that is open, where the browser's own question picks it: Firefox (DUB-216). */
  used?(): string | null;
  /** The mics there are; labels only once allowed. */
  devices(): Promise<MicDevice[]>;
  /** Hears each time one is plugged in or out, until the answer is called (DUB-132). */
  onDevices(changed: () => void): () => void;
  /** Turns the mic off, and Hear yourself with it. */
  close(): void;
  /** Test mic: records the open mic until stopRecording. `since`: a moment on the page's clock (`performance.now()`) the
   *  recording goes back to, so what was said just before isn't lost (DUB-213). */
  startRecording(since?: number): void;
  stopRecording(): Promise<MicClip>;
  /** Stops a recording started with startRecording and gives its sound, for a take (DUB-11): what there is of it when
   *  the mic went away meanwhile, no samples when it ended before there was any (DUB-123). */
  stopTake(): Promise<Recording>;
  /** Hear yourself live (headphones advised). */
  monitor(on: boolean): void;
}

/** Sound from the mic: samples from -1 to 1, `rate` a second. */
export interface Recording {
  rate: number;
  samples: Float32Array;
  /** When it began, on the page's clock (`performance.now()`); left out where that isn't known. */
  fromMs?: number;
}

/** A test recording, kept in memory only. */
export interface MicClip {
  seconds: number;
  /** No sound came in at all: the microphone is unplugged or muted (DUB-222). */
  silent?: boolean;
  /** Plays it once, from where it was paused, and says when it's over; fails when it can't be played (DUB-99). */
  play(onEnd: () => void): Promise<void>;
  pause(): void;
  /** How far it is, 0 to 1. */
  position(): number;
}

/** The microphone picked last time (Settings, Join a party); null: none, so the default one. */
export interface MicChoice {
  load(): string | null;
  /** Its name too: once it isn't connected nothing else knows it (DUB-221). */
  save(deviceId: string | null, name?: string): void;
  name?(): string | null;
}

/** The app's language picked on this computer (DUB-181). */
export interface LanguageChoice {
  /** null: none picked yet. */
  load(): string | null;
  save(code: string): void;
  /** The languages the computer is set to, the most wanted first ("pl-PL"). */
  system(): readonly string[];
}

/** The name a browser player used last time. */
export interface NameStore {
  load(): string;
  save(name: string): void;
}

/** Whether the relay answers, checked from launch (ping and pong). */
export type RelayState = "connecting" | "online" | "offline";
export interface RelayWatch {
  /** Watches the relay at url until the returned function is called. */
  watch(url: string, on: (state: RelayState) => void): () => void;
}

export type ProjectState = "downloading" | "copying" | "finding" | "ready" | "unreadable" | "unfinished";

/** A project row (DUB-6). `percent` while the playback copy is made and while lines are found (DUB-7). */
export interface Project {
  id: string;
  name: string;
  lengthMs: number | null;
  editedMs: number;
  state: ProjectState;
  percent: number | null;
  /** How many characters and lines its script has; null or missing when not known. */
  characters?: number | null;
  lines?: number | null;
  /** How many of its lines have no character (DUB-219). */
  unassigned?: number | null;
  /** The id it goes by in every copy of it (DUB-219). */
  origin?: string;
  /** While finding lines: the step it's on. */
  step?: FindStep | null;
  /** Why it's unfinished, when the app knows. */
  error?: string | null;
  /** The parts of the whole video kept, when it was cut (DUB-17); missing = all of it. */
  clip?: Clip | null;
  /** Disk space its folder takes; null or missing when not known (DUB-51). */
  sizeBytes?: number | null;
  /** Its voices don't match its lines: it can't be hosted or dubbed until they're made again (DUB-102). */
  needsVoices?: boolean;
  /** Stop was pressed, and the work on it hasn't ended yet. */
  stopping?: boolean;
  /** How its lines were found last; missing when not known. */
  find?: FindHints;
}

/** Parts of the whole video ([from, to] in ms of it), played one after another. */
export interface Clip { sourceMs: number; parts: [number, number][] }

/** From and To of a video: null is the start, the end. */
export interface Part { fromMs: number | null; toMs: number | null }

/** Someone who speaks in the video. */
export interface Character {
  id: string;
  name: string;
  /** #RRGGBB */
  colour: string;
}

/** One line: who says what, from start to end. */
export interface Line {
  id: string;
  /** A character's id; null while nobody says it. */
  character: string | null;
  startMs: number;
  endMs: number;
  text: string;
}

export interface Script {
  characters: Character[];
  lines: Line[];
}

/** The host's projects, kept on the desktop. */
export interface VideoPreview { lengthMs: number; pictureUrl: string | null }

/** A YouTube video, looked up from a pasted link. */
/** `heights`: the picture heights it can be downloaded at (1080, 720, …), highest first. */
export interface LinkPreview extends VideoPreview { url: string; title: string; heights?: number[]; /** Small pictures of all of it, when it has them (DUB-149). */ frames?: LinkFrames | null }

/** Pictures of a linked video, one every `everyMs`, `columns` by `rows` of them on each sheet (`sheets` are URLs, in order). */
export interface LinkFrames { width: number; height: number; columns: number; rows: number; everyMs: number; sheets: string[] }

/** The part of a linked video to keep: null is the start, the end. */
export interface LinkPart { url: string; lengthMs: number; fromMs: number | null; toMs: number | null; /** At most this high; null: the best. */ maxHeight?: number | null }

export interface ProjectsPort {
  /** Rejects with a message to show, also when the projects folder is missing (DUB-149). */
  list(): Promise<Project[]>;
  /**
   * Starts importing the video at `path`, then finds its characters and lines with
   * `hints`; the row comes back at once. Without a name it takes the file's.
   * Rejects when the lines recognition model isn't downloaded.
   */
  create(path: string, name?: string, hints?: FindHints, part?: Part): Promise<Project>;
  /** Makes the playback copy again from these parts of the whole video; the lines move with it.
   * The row shows the progress (state "copying"). */
  recut(id: string, parts: [number, number][]): Promise<Project>;
  /** Looks up a pasted YouTube link; rejects with a message to show. */
  lookLink(text: string): Promise<LinkPreview>;
  /** Like create, from a link: downloads just the part, then imports it. */
  createFromLink(part: LinkPart, name: string, hints?: FindHints): Promise<Project>;
  retry(id: string): Promise<Project>;
  /** Stops a download, a copy or line finding; the row comes back unfinished ("Stopped") as an event, or ready with
   *  its voices out of date when only they were left. So does one whose voices `regenerateVoices` was making. A stopped cut (`recut`) comes back ready, with the old video and "Stopped". */
  stop(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Rejects with a message to show when the name can't be used. */
  rename(id: string, name: string): Promise<Project>;
  /** Shows the project's folder in the system file manager. */
  reveal(id: string): Promise<void>;
  /** Writes a ready project to `path` as a project file (.dubit, DUB-52); resolves with where it went,
   *  rejects with a message to show. */
  exportFile?(id: string, path: string): Promise<string>;
  /** Makes a new project from a project file; rejects with a message to show. When the project in it is
   *  already in Projects (imported before, or the one it came from), nothing is imported and it resolves
   *  with that project's name, unless `again` (Jakub, 20 Dec 13:51). */
  importFile?(path: string, again?: boolean): Promise<{ project: Project } | { alreadyThere: string }>;
  /** Project files the app was opened with (from the file manager), now and later, until the returned function is called. */
  onOpened?(listener: (paths: string[]) => void): () => void;
  /** Hears that a project file was opened while the app runs, without taking it: `onOpened` gives it. */
  onFileWaiting?(listener: () => void): () => void;
  /** Opens the system file manager with this file selected. */
  showFile?(path: string): void;
  /** A URL the page can play the playback copy from. Another one each time: after a cut the file has the same name (B1). */
  videoUrl(id: string): Promise<string>;
  /** A look at a video before it becomes a project; rejects with a message when the app can't read it. */
  preview(path: string): Promise<VideoPreview>;
  /** A URL of a small picture of such a video at `ms`; rejects when there is none there (DUB-149). */
  previewAt?(path: string, ms: number): Promise<string>;
  /** A URL of a small picture from the start of the video (made the first time it's asked for). */
  pictureUrl(id: string): Promise<string>;
  /** How loud the video is: one byte (0 to 255) per 1/50 s. */
  waveform(id: string): Promise<Uint8Array>;
  /** The project's characters and lines (empty when none were saved). */
  script(id: string): Promise<Script>;
  /** Checks and saves them; rejects with a message to show. Resolves with the script as saved (lines sorted). */
  saveScript(id: string, script: Script): Promise<Script>;
  /** Each line's own voice from the original (DUB-57); empty when the project has none (no voice split files). */
  originals?(id: string): Promise<OriginalVoice[]>;
  /** The background, the character and the other voices of a line from `fromMs` to `toMs` of the video, as
   *  `clipSounds.ts` reads them (DUB-207); empty until the project's voices are made. */
  lineSounds?(id: string, line: string, fromMs: number, toMs: number): Promise<ArrayBuffer>;
  /** Called each time the project's original takes have been made again, or that failed. */
  onOriginals?(id: string, listener: () => void): () => void;
  /** How far making them again has got, while it runs (Jakub, 20 Dec 22:36: "some progress when the voices are being done"). */
  onVoicesProgress?(id: string, listener: (percent: number, step: VoicesStep) => void): () => void;
  /** Whether the project's voices don't match its saved lines (DUB-102). */
  needsVoices?(id: string): Promise<boolean>;
  /** How far making the project's voices is right now, for a screen opened meanwhile; null when nothing makes them. */
  voicing?(id: string): Promise<{ percent: number; step?: VoicesStep } | null>;
  /** Makes the project's voices: what's out of date, or all of them again when nothing is. Resolves once they're made,
   *  rejects with a message to show. `onVoicesProgress` says how far it is. */
  regenerateVoices?(id: string): Promise<void>;
  /** Finds the characters and lines again, in place of the ones it has, then makes the voices when `voices`. Resolves
   *  once it started; the row shows the progress (state "finding"). Stopped or failed, the project comes back as it was. */
  regenerateLines?(id: string, voices: boolean, hints: FindHints): Promise<void>;
  /** Progress and finished rows. */
  subscribe(listener: (p: Project) => void): () => void;
  folder(): Promise<string>;
  setFolder(path: string): Promise<string>;
  /** Moves the projects to another folder and uses it. On a rejection (with a message to show) nothing has changed.
   *  `left`: the projects are moved, but some old files couldn't be deleted. `stop` ends the copy: it rejects with "Stopped" (DUB-68). */
  moveFolder(path: string, progress: (percent: number) => void, stop: AbortSignal): Promise<{ left: boolean }>;
}

/** A line's own voice, kept in the project as a take (DUB-56), as the editor shows and plays it (DUB-57). */
export interface OriginalVoice {
  line: string;
  /** The character it was made for ("" for an unassigned line). */
  character: string;
  /** Where in the video it was cut from. */
  fromMs: number;
  toMs: number;
  url: string;
  /** Its loudness, 50 bytes a second. */
  wave: Uint8Array;
}

/** What making a project's voices is doing: splitting them from the music, or saving each line's. */
export type VoicesStep = "split" | "takes";

/** Plays sound files in time with the video (DUB-57: one character's voices alone). */
export interface SoundPort {
  /** Plays each clip at its place on the video's clock (`fromMs`), starting from `atMs` now, in place of what played before. */
  play(clips: { url: string; fromMs: number }[], atMs: number, volume: number): void;
  stop(): void;
}

/** The beeps of the countdown before a take (DUB-143). */
export interface BeepPort {
  /** Turns the sound on. Called in a press: browsers allow none before one. */
  ready(): void;
  /** One short beep now, in place of one that hasn't sounded yet. */
  beep(): void;
  /** Silence, also for a beep that hasn't sounded yet. */
  stop(): void;
}

/** A file dragged over the window: "over" while it hovers, then "drop" or "leave". */
export type FileDrag = { kind: "over" } | { kind: "leave" } | { kind: "drop"; paths: string[] };

/** System file and folder pickers; null when cancelled. */
/** What Export would make (DUB-13); sizes in bytes. */
export interface ExportInfo {
  /** The export folder, remembered. */
  folder: string;
  /** The folder made inside it: "<project> <yyyy-mm-dd>". */
  name: string;
  /** The project's name as a file name. */
  project: string;
  /** "<Character>, <Player>" for each character with kept takes. */
  voices: string[];
  /** Lines without a kept take. */
  originalLines: number;
  sizes: { video: number; subtitles: number; voices: number; original: number };
  /** Every character, and whether it was left out last time (DUB-56). */
  characters: { id: string; name: string; muted: boolean }[];
  /** The original voices are split from the music (the voice split files are here): nothing is turned down. */
  split: boolean;
}

/** What a long export is doing before it mixes (DUB-56): splitting the sound, then keeping each line's voice. */
export type ExportStep = "split" | "voices" | "mix";

export interface ExportOptions {
  /** The last export's folder, which this one replaces (Jakub, 17 Dec 22:14). */
  replace?: string;
  /** The game's last export: the players get it back if this one isn't finished. */
  last?: string;
  video: boolean;
  subtitles: boolean;
  voices: boolean;
  original: boolean;
  /** How far the original voices are turned down under the takes, in dB (positive). */
  duckDb: number;
  /** The original voices are silent under the takes (duckDb is ignored). */
  muteOriginal: boolean;
  /** The characters whose original voice is left out of the dubbed video, by id (DUB-56); their takes stay (DUB-57). */
  muted: string[];
  folder: string;
}

export interface Exported { folder: string; sent: boolean | null; notSent?: string | null; listed?: boolean }

export interface ExportPort {
  info(project: string): Promise<ExportInfo>;
  /** Stops the running export: `run` rejects with "Stopped", and the last export stays. Too late at 100 percent. */
  stop?(): void;
  /** Answers with the folder made, and whether the party's players are being sent it: null when there is no party.
   *  `notSent` says why not, and `listed` whether Library has it (DUB-222). */
  run(project: string, options: ExportOptions, onProgress: (percent: number) => void, onStep?: (step: ExportStep, percent: number) => void): Promise<Exported>;
  /** Sends the players the export in this folder again, without exporting (DUB-220). */
  send?(project: string, folder: string): Promise<Exported>;
  /** Opens the folder in the file manager. */
  show(path: string): void;
  /** The dubbed video in an export folder, as a URL to play, if it has one (DUB-31). Another one each time, or
   *  after exporting again the web view plays what it kept of the last one (Jakub, 17 Dec 23:54). */
  preview?(folder: string): Promise<string | null>;
  /** Its subtitles, as a URL to show with it; null when they weren't exported. */
  subtitles?(folder: string): Promise<string | null>;
}

export interface PickerPort {
  video(): Promise<string | null>;
  /** A folder, titled `title`, opened at `start` (the folder in use; "" lets the system choose) (DUB-58). */
  folder(title: string, start: string): Promise<string | null>;
  /** A project file to import (DUB-52). */
  projectFile?(): Promise<string | null>;
  /** Where to export a project file, `<projectName>.dubit` filled in. */
  saveProjectFile?(projectName: string): Promise<string | null>;
  /** Files dragged onto the window from the file manager, until the returned function is called. */
  onFileDrag?(listener: (d: FileDrag) => void): () => void;
}

/** The extension of project files (DUB-52). */
export const PROJECT_FILE_EXTENSION = "dubit";

/** Extensions New project takes (the system picker's filter, and drops). */
export const VIDEO_EXTENSIONS = ["mp4", "mov", "mkv", "webm", "avi", "m4v"];

/** The steps of Find lines, in order; the last two save each voice in the project (DUB-56). */
export type FindStep = "sound" | "words" | "voices" | "group" | "split" | "takes";
export interface FindHints {
  /** Exactly this many characters; null detects them. */
  characters: number | null;
  /** A language code like "en"; null detects it. */
  language: string | null;
  /** Don't find lines: the project starts with none (Jakub, 16 Dec). */
  skip?: boolean;
  /** The Advanced settings that were changed; the rest are the defaults (DUB-142). */
  changes?: Partial<FindRules>;
}

/** What makes a person and what ends a line. */
export interface FindRules {
  /** Two voices at least this alike, in percent, are one person; only without a number of characters. */
  onePerson: number;
  /** Who speaks less is nobody of their own; only without a number of characters. */
  personMs: number;
  /** Quiet for this long, and what comes next is a new line. */
  pauseMs: number;
  /** A line that takes longer is split evenly where sentences end. */
  lineMs: number;
  /** A line with more letters is split the same way; 0 is no limit. */
  lineLetters: number;
}

/** The model files: lines recognition (Whisper Large v3 Turbo with speaker detection) and voice split. There is one
 *  of each, downloaded and removed together (Jakub, 20 Dec 18:12). */
export interface SpeechModelState {
  /** Every file is here: projects can be made. */
  ready: boolean;
  /** The size of all the files. */
  bytes: number;
  /** What is left to download (0 once they're here). */
  left: number;
  /** The files not here yet, by their path in the models folder. */
  missing: string[];
}

/** How far a download of the models is (0–100): all of it, and each file it's getting, by its path in the models
 *  folder. The files download at the same time. */
export interface SpeechDownload {
  percent: number;
  files: Record<string, number>;
}

/** A language the speech model knows. */
export interface Language {
  /** As FindHints takes it, like "en". */
  code: string;
  /** In English. */
  name: string;
}

export interface SpeechPort {
  model(): Promise<SpeechModelState>;
  /** Every language the model knows, in any order. */
  languages(): Promise<Language[]>;
  /** The Advanced settings nobody changed. */
  findDefaults(): Promise<FindRules>;
  /** Downloads the files that are missing. Rejects with "Stopped" after stop(). While one is running, joins it
   *  instead of starting another. */
  download(progress: (now: SpeechDownload) => void): Promise<void>;
  /** The download that is running (started from any screen), or null. */
  running(): SpeechDownload | null;
  /** Stops the download that is running. */
  stop(): void;
  /** Removes the downloaded files (they can be downloaded again); rejects with a message to show. */
  remove(): Promise<void>;
}

/** todo: nothing yet; recorded: not kept yet; moved: the line's times changed after its take. */
export type TakeState = "todo" | "recorded" | "kept" | "later" | "moved";

/** A line of the project and its take, in time order (DUB-11). */
export interface LineTake {
  line: string;
  state: TakeState;
  /** Where in the video the take was recorded; null with no take. */
  startMs: number | null;
  /** How far the host moved the take; positive is later. */
  offsetMs: number;
  /** Turned up or down to the loudness of the voice it replaces (DUB-64: Match original volume). */
  normalized?: boolean;
  /** Which of the line's takes this is, counting from 1; null with no take (DUB-93). */
  number: number | null;
  /** The takes to go back to, newest first. */
  previous: PreviousTake[];
}

/** A take of the line before its current one (DUB-93). */
export interface PreviousTake { number: number; startMs: number; offsetMs: number }

/** The party that goes on after a crash: how far its game was, null without one, and the folder it was exported to (DUB-216). */
/** A party the app left open. `answered` false: the server didn't say whether it still is (DUB-220). `code`: as players
 *  see it, null for a Local party. `people`: who was in it. */
export interface LeftParty { project: string | null; local?: boolean; answered?: boolean; code?: string | null; people?: string[] }

export interface Reopened { game: "recording" | "ended" | null; exported: string | null }

/** A game a crash left: its id, and its project's id and name. */
export interface LeftGame { id: string; project: string; name: string }

/** The takes of a project's game, from `start` to `end` (DUB-79). Each call answers with every line's take. */
export interface TakesPort {
  list(project: string): Promise<LineTake[]>;
  /** The line Record stood on before a reload, to open on; null: none (DUB-123). `stand` tells which one it is on. */
  place?(): Promise<string | null>;
  stand?(project: string, line: string): void;
  /** A new recording for the line, not kept yet; the one it had becomes a previous one (DUB-93); `normalize` (on unless false) turns it to
   *  the loudness of the voice it replaces (DUB-64). */
  save(project: string, line: string, startMs: number, recording: Recording, normalize?: boolean): Promise<LineTake[]>;
  /** Match original volume on or off for the line's take (DUB-64). */
  normalize?(project: string, line: string, on: boolean): Promise<LineTake[]>;
  /** Goes back to a previous take: it's the line's take again, not kept yet (DUB-93). */
  use(project: string, line: string, number: number): Promise<LineTake[]>;
  /** Takes the line's take away for another try: it becomes a previous one, and the line is to do again (DUB-185). */
  clear(project: string, line: string): Promise<LineTake[]>;
  keep(project: string, line: string): Promise<LineTake[]>;
  move(project: string, line: string, offsetMs: number): Promise<LineTake[]>;
  later(project: string, line: string, on: boolean): Promise<LineTake[]>;
  /** Where the app can play one of the line's takes from. */
  audioUrl(project: string, line: string, number: number): Promise<string>;
  /** The take's loudness, 50 bytes a second (DUB-26). */
  waveform?(project: string, line: string, number: number): Promise<Uint8Array>;
  /** Hears when takes changed other than by these calls, until the answer is called (DUB-148). */
  onChange?(changed: () => void): () => void;
  /** Starts a game of the project: no takes, nothing left for later (DUB-29). The last game's takes go. Fails, and they
   *  stay, without enough room on the disk (DUB-148). */
  start?(project: string): Promise<void>;
  /** The game is over: its takes go. */
  end?(): Promise<void>;
  /** The game played alone that a crash left, not exported yet; null when there is none (DUB-151). `goOn` goes on with it
   *  and says whether its Result was open, `drop` deletes its takes. */
  left?(): Promise<LeftGame | null>;
  goOn?(id: string): Promise<boolean>;
  drop?(id: string): Promise<void>;
  /** How far the game is, for after a crash: its Result is open; the folder it's exported to as it is now, if it is. */
  stage?(ended: boolean, exported: string | null): Promise<void>;
}

/** One of a player's takes in a party, with its sound. */
export interface PartyTake { number: number; startMs: number; offsetMs: number; normalize: boolean; recording: Recording }

/** Everything a player has of a line in a party's game. */
export interface PartyLine {
  line: string;
  state: Exclude<TakeState, "moved">;
  /** How many takes were recorded; the last one's number. */
  tries: number;
  take: PartyTake | null;
  /** The takes to go back to, newest first. */
  previous: PartyTake[];
  /** Kept, and the host has it. */
  sent: boolean;
}

/** What a player had of a game: the lines, and those Record stood on, the last one first. */
export interface PartyGame { lines: PartyLine[]; places: string[] }

/** Keeps a player's takes on their own device while a game lasts, so a reload or a restart has them (Jakub, 25 Dec:
 *  "i cant see it in previous takes and i dont see the waveform (when i refresh page and rejoin the lobby)", "you should
 *  resume on the take you left"). */
export interface TakeShelf {
  /** Other games of the party, and old ones, go. */
  load(party: string, game: number): Promise<PartyGame>;
  save(party: string, game: number, line: PartyLine): Promise<void>;
  /** Record stands on this line. */
  stand(party: string, game: number, line: string): Promise<void>;
}

/** A dubbed video exported on this computer (DUB-29). */
export interface DubbedVideo {
  folder: string;
  /** The dubbed video file, when one was made. */
  video: string | null;
  /** Its file isn't there any more: it was moved or deleted. */
  missing?: boolean;
  /** It is in the Library folder, so it goes along when that is moved (DUB-222). */
  inLibrary?: boolean;
  project: string;
  /** "<Character>, <Player>" for each voice. */
  voices: string[];
  lengthMs: number;
  dubbedMs: number;
  /** A picture of it, to show; none for videos saved before 17 Dec. */
  pictureUrl?: string | null;
  /** Disk space its export folder takes; null or missing when not known (DUB-51). */
  sizeBytes?: number | null;
}

export interface VideosPort {
  /** Newest first. */
  list(): Promise<DubbedVideo[]>;
  /** Opens the file manager at it; rejects with a message to show. */
  show(path: string): Promise<void>;
  /** The dubbed video in its folder, as a URL to play; null when it isn't there any more (DUB-80). */
  url(folder: string): Promise<string | null>;
  /** Its subtitles, as a URL to show with it; null when they weren't exported. */
  subtitles?(folder: string): Promise<string | null>;
  /** Deletes its folder and everything in it, for good, and takes it off the list. */
  remove(folder: string): Promise<void>;
  /** Its name in the list; the folder and files keep theirs. */
  rename(folder: string, name: string): Promise<void>;
  /** The Library folder, where Export puts dubbed videos; desktop only (DUB-59). */
  folder?(): Promise<string>;
  /** Uses another Library folder; the videos already dubbed stay where they are. */
  setFolder?(path: string): Promise<string>;
  /** Moves every dubbed video into it and uses it. On a rejection (with a message to show) nothing has changed.
   *  `left`: they are moved, but some old files couldn't be deleted. `stop` ends the copy: it rejects with "Stopped" (DUB-68).
   *  `moved`: each video's folder before and now. */
  moveFolder?(path: string, progress: (percent: number) => void, stop: AbortSignal): Promise<{ left: boolean; moved?: [from: string, to: string][] }>;
}

/** A folder setting that can take its contents along: Projects folder, Library folder (DUB-59). */
export interface MovableFolder {
  folder(): Promise<string>;
  setFolder(path: string): Promise<string>;
  moveFolder(path: string, progress: (percent: number) => void, stop: AbortSignal): Promise<{ left: boolean }>;
  /** How many things a move would take along. */
  count(): Promise<number>;
  /** How many others are saved somewhere else: a move leaves them there (DUB-222). */
  elsewhere?(): Promise<number>;
}

/** Where to host a party (DUB-22). */
export type Hosting = "alone" | "local" | "online";

/** The hosting choice, remembered on this computer. */
/** The party server last joined through (DUB-24). */
/** Where the web page came from (a location, or part of one). */
export interface PageAddress { protocol: string; hostname: string; port: string }

export interface JoinServerStore {
  load(): string | null;
  save(server: string): void;
}

export interface HostingChoice {
  load(): Hosting | null;
  save(h: Hosting): void;
}

/** Someone connected to the local server. */
export interface ServerPerson {
  id: number;
  /** Empty while connecting (not in a lobby yet). */
  name: string;
  role: "host" | "player" | "connecting";
  device: Device;
  address: string;
  /** Milliseconds since 1970. */
  since: number;
}

export interface ServerStatus {
  running: boolean;
  port: number;
  /** This computer's address players type, before the port (DUB-25), e.g. 192.168.1.20 or [fd00::20]. */
  here?: string;
  /** Also serving the web app, over https on the same port (DUB-31). */
  web?: boolean;
  /** The Mac's firewall refuses players on other devices (DUB-192): this app, or every app. */
  blocked?: "app" | "all" | null;
  people: ServerPerson[];
}

export interface LogLine {
  /** Milliseconds since 1970. */
  at: number;
  text: string;
}

/** The local server on this computer (DUB-22). */
export interface LocalServerPort {
  status(): Promise<ServerStatus>;
  /** Fails with the reason, e.g. "Port 7777 is in use, pick another". */
  start(port: number, web?: boolean): Promise<ServerStatus>;
  /** Has the Mac's firewall let players in, once macOS got an administrator's password; `prompt` says why it asks. The
   *  status is still blocked when they said no. */
  allow?(prompt: string): Promise<ServerStatus>;
  stop(): Promise<void>;
  disconnect(id: number): Promise<void>;
  logs(): Promise<LogLine[]>;
  clearLogs(): Promise<void>;
}

/** A newer version of the desktop app on its release, and the version running now (DUB-37). */
export interface UpdateOffer {
  version: string;
  current: string;
  /** The release's page, to download it by hand (Jakub, 19 Dec); absent when unknown. */
  page?: string;
  /** What's new in it, as written on GitHub (DUB-146): Markdown, shown as plain text; absent when nothing is written. */
  news?: string;
}

/** In-app updates (DUB-37): desktop release builds only. */
export interface UpdatesPort {
  /** A newer version, or null: none, no network, or a build that doesn't update. Never rejects. */
  check(): Promise<UpdateOffer | null>;
  /** Downloads it, checks its signature, installs it and restarts the app; progress in whole percent. Rejects with why. */
  install(progress: (percent: number) => void): Promise<void>;
  /** Opens the release's page in the browser. */
  openPage(): void;
}

export interface AppOpener {
  /** Asks the browser to open the app with this link. A page never learns whether it did. */
  open(link: string): void;
  /** Whether the page may do it unasked: just opened, in a browser that says nothing when there is no app. */
  byItself: boolean;
}

export interface PartyLinksPort {
  /** Party links the app was opened with, now and later, until the returned function is called. */
  onOpened(listener: (link: string) => void): () => void;
}

export interface Platform {
  device: Device;
  /** Browser: the local server the page was opened for (?server=…): its one party is joined without a code (DUB-31). */
  localServer?: string;
  /** Browser: the page's own address. A local server's page joins that server by default (DUB-36). */
  page?: PageAddress;
  clipboard: ClipboardPort;
  profile?: ProfilePort;
  host?: HostPort;
  window?: WindowPort;
  player?: PlayerPort;
  mic?: MicPort;
  names?: NameStore;
  micChoice?: MicChoice;
  language?: LanguageChoice;
  relay?: RelayWatch;
  projects?: ProjectsPort;
  /** Sound in time with the editor's video (DUB-57). */
  sound?: SoundPort;
  beep?: BeepPort;
  takes?: TakesPort;
  /** A player's takes in a party, kept over a reload (DUB-123). */
  takeShelf?: TakeShelf;
  picker?: PickerPort;
  /** Export the dubbed video (DUB-13). */
  exporter?: ExportPort;
  videos?: VideosPort;
  speech?: SpeechPort;
  hosting?: HostingChoice;
  joinServer?: JoinServerStore;
  server?: LocalServerPort;
  updates?: UpdatesPort;
  /** The running app's version, "0.1.140". */
  version?: () => Promise<string>;
  /** The Online relay the deployment ships with ("" when none). */
  defaultRelay?: () => Promise<string>;
  /** The browser link base the build ships with ("" when none). */
  defaultWeb?: () => Promise<string>;
  /** The relay a browser uses (desktop takes it from the profile). */
  relayUrl?: string;
  /** From a join link (/j/KXR-428). */
  joinCode?: string;
  /** Browser: opens the desktop app; not there on phones and tablets, which have none (DUB-201). */
  app?: AppOpener;
  /** Desktop: the party links the app is opened with (DUB-201). */
  partyLinks?: PartyLinksPort;
  /** Takes the code out of the page's address: that party is over (DUB-129). */
  forgetJoinCode?: () => void;
}
