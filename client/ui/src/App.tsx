import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./tokens/tokens.css";
import "./tokens/old-browsers.css";
import "./components/app.css";
import "./components/phone/phone.css";
import type { CastCharacter, CastPart, Hosting, LeftGame, LeftParty, LobbyView, Platform, Profile, PlayerView, ProfileDraft, Project, ProjectsPort, Reopened, Script, Theme, ThemeColours, UpdateOffer, WindowPort } from "./ports";
import { StartScreen } from "./features/start/StartScreen";
import { SetupWizard } from "./features/setup/SetupWizard";
import { TitleBar } from "./components/TitleBar";
import { Sidebar, SidebarButton, startsOpen, type PartyPage, type Place } from "./components/Sidebar";
import { LocalServerScreen, useServer } from "./features/local-server/LocalServerScreen";
import { VideosView } from "./features/home/LibraryViews";
import type { Draft } from "./features/projects/draft";
import { ProjectsView } from "./features/projects/ProjectsView";
import { EditorScreen } from "./features/projects/EditorScreen";
import { SettingsView } from "./features/settings/SettingsView";
import { LeaveDialog } from "./features/settings/LeaveDialog";
import { LobbyScreen } from "./features/lobby/LobbyScreen";
import { RecordScreen } from "./features/record/RecordScreen";
import type { Going } from "./features/record/useRecord";
import { PartyRecord } from "./features/record/PartyRecord";
import { knowTakes } from "./features/record/knowTakes";
import { usePartyTakes } from "./features/record/usePartyTakes";
import { SessionScreen, everyoneDone, playersLinesLeft } from "./features/session/SessionScreen";
import { PlayerProgress } from "./features/session/PlayerProgress";
import { ExportScreen } from "./features/export/ExportScreen";
import { followMoves } from "./features/export/followMoves";
import { doing, useExport } from "./features/export/useExport";
import { ResultScreen } from "./features/result/ResultScreen";
import { closeDrawer } from "./components/phone/openDrawers";
import { usePhone } from "./components/phone/usePhone";
import { isTyping } from "./components/keys";
import type { Resume } from "./components/VideoPlayer";
import { PhoneNotesProvider } from "./features/notifications/PhoneNotes";
import { PhoneLobby } from "./features/player/PhoneLobby";
import { PhoneProgress } from "./features/session/PhoneProgress";
import { PhoneResult } from "./features/result/PhoneResult";
import { JoinScreen } from "./features/join/JoinScreen";
import { formatCode } from "./features/join/code";
import { pageUrl, partyLink, readPartyLink } from "./features/join/partyLink";
import { PlayScreen, type Invite, type Where } from "./features/play/PlayScreen";
import { AllowPlayersDialog } from "./features/local-server/firewall";
import { DEFAULT_PORT, appUrl, localUrl } from "./features/local-server/address";
import { PlayerLobby, inLobby, isLive, leaveParty, useMic, usePlayer, useTellLobby } from "./features/player";
import type { Saver } from "./components/saver";
import { useBackNav } from "./components/useBackNav";
import { nothingKept } from "./components/kept";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { UpdateDialog } from "./components/UpdateDialog";
import { andPeople } from "./components/peopleList";
import { Catch, Stopped } from "./components/Stopped";
import { createNotes, type Notes } from "./features/notifications/notes";
import { Bell, PopUps } from "./features/notifications/Notifications";
import { NotifyProvider, type Notify } from "./features/notifications/NotifyContext";
import { freed, hostNotes, isUrgent, lostLine, onProgress, playerNoteOpens, playerNotes, saidThere, savedSince } from "./features/notifications/partyNotes";
import { useClosesAt } from "./features/lobby/closing";
import { LEFT_PARTY, askAgainIn, mayBeOpen, stillOpen } from "./features/notifications/leftParty";
import { projectNote } from "./features/notifications/projectNotes";
import { applyColours } from "./theme/theme";
import { knownLanguage, setLanguage, useLanguage, t, reason } from "./language";
import { SavedDialog } from "./components/SavedDialog";
import { nothingComes } from "./features/result/awaited";
import { useDownloads } from "./features/result/useDownloads";
import { useGameOver, useOpensResult } from "./features/result/useGameOver";
import { useGameEnd } from "./features/result/useGameEnd";
import { takingNow, waitingTakes } from "./features/session/waitingTakes";
import { losesWork, type Work } from "./features/projects/losesWork";

const SCHEME: Record<Theme, string> = { system: "light dark", light: "light", dark: "dark" };

/** The lobby's title: its code, or its host's name when there is no code to show (a local party; Jakub, 19 Dec 21:24). */
const lobbyTitle = (code: string | null, host: string | null) => (code ? t("nav.lobby_code", { code }) : host ? t("nav.lobby_of", { name: host }) : t("nav.lobby"));

/** Puts a theme and its colours on the page. */
function showLook(theme: Theme, colours: ThemeColours) {
  document.documentElement.style.colorScheme = SCHEME[theme];
  applyColours(document.documentElement, colours);
}

/** The views of a party and its game. */
const GAME: Place[] = ["lobby", "server", "record", "dub", "result"];

const inSession = (s: string | undefined) => s === "connecting" || s === "open" || s === "joined" || s === "reconnecting";

/** Desktop app: first launch, then Home, hosting and joining. */
function DesktopApp({ platform }: { platform: Platform & Required<Pick<Platform, "profile">> }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  // Settings from a newer version of the app (DUB-74): nothing opens, so nothing is saved over them.
  const [loadError, setLoadError] = useState("");
  const [place, setPlace] = useState<Place>("projects");
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  // Whether the game has a take: closing one without any loses nothing (DUB-217).
  const [hasTakes, setHasTakes] = useState(false);
  const takes = useMemo(() => platform.takes && knowTakes(platform.takes, setHasTakes), [platform.takes]);
  // What Record is doing, for closing the window during a take.
  const going = useRef<Going | null>(null);
  // The search and the scroll position of Projects and Library.
  const [kept] = useState(() => ({ projects: nothingKept(), videos: nothingKept() }));
  const player = usePlayer(platform.player);
  const downloads = useDownloads(player, platform.player);
  // The line Record opens on, from a notification about its take (DUB-220).
  const [openLine, setOpenLine] = useState<string | null>(null);
  const lobbyClosesAt = useClosesAt(lobby);
  const partyClosesAt = useClosesAt(player);
  // "Join another party" after a party ended goes back to the cards (DUB-36).
  const [leftEnded, setLeftEnded] = useState(false);
  useEffect(() => { if (player.status !== "ended") setLeftEnded(false); }, [player.status]);
  const playing = inLobby(player) && !(player.status === "ended" && leftEnded);
  // Still in the party (not removed or ended): the sidebar shows it and its connection.
  const live = isLive(player.status);
  // The setup wizard: first launch (no profile) or Run setup again (DUB-21).
  const [setup, setSetup] = useState(false);
  // Singleplayer's lobby (DUB-36): Start singleplayer until Change mode.
  const [solo, setSolo] = useState(false);
  // The player's takes last as long as the game (DUB-38).
  const partyTakes = usePartyTakes(platform.player, player, live && !!player.recording, platform.takeShelf);
  // The mic is open in a lobby, yours or one you joined (DUB-36: Microphone sits in every lobby).
  const hostingNow = inSession(lobby?.status);
  // In Settings and setup only while Audio is shown (DUB-105). The screen counts too: the microphone goes as it's left,
  // not a moment later, when the next screen may have opened it.
  const [audioShown, setAudioShown] = useState(false);
  const micOn = (audioShown && (place === "settings" || setup || profile === null)) || (place === "lobby" && (playing || solo || hostingNow));
  const mic = useMic(micOn ? platform.mic : undefined, platform.micChoice);

  // Where to host (DUB-22); remembered on this computer. Singleplayer has its own card now (DUB-36).
  const [hostMode, setHostMode] = useState<Where>(() => (platform.hosting?.load() === "local" ? "local" : "online"));
  const localParty = useRef(false);
  localParty.current = hostMode === "local";
  // Who plays what (DUB-9): the host session keeps it, before and during a party.
  const castTo = platform.host;
  const characters = useRef(new Map<string, string>());
  const onCast = useCallback((c: CastCharacter[], project?: string) => {
    characters.current = new Map(c.map((x) => [x.id, x.name]));
    void castTo?.setCast?.(c, project);
  }, [castTo]);
  // Who left the lobby and which characters they had, for its status bar (finding 33). Not who the host removed.
  const [left, setLeft] = useState<{ name: string; characters: string[] }[]>([]);
  const onAssign = useCallback((id: string, part: CastPart) => void castTo?.assign?.(id, part), [castTo]);
  const castProps = castTo?.assign ? { onCast, onAssign } : {};
  // The build's online relay, for Use online and as the first party server to try (DUB-24).
  const [online, setOnline] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    platform.defaultRelay?.().then((u) => on && setOnline(u.trim() || null), () => {});
    return () => { on = false; };
  }, [platform]);
  const [serverStatus, setServerStatus, refreshServer] = useServer(platform.server, place === "server" || place === "lobby");
  const serverOn = !!serverStatus?.running;
  // The local server's port, kept for the next party (DUB-50).
  const [port, setPort] = useState(DEFAULT_PORT);
  // Asking to let players through the Mac's firewall (DUB-192). A no leaves the warning, which can ask again.
  const [allowing, setAllowing] = useState(false);
  const askToAllow = platform.server?.allow ? () => setAllowing(true) : undefined;
  const allow = () => {
    setAllowing(false);
    void platform.server!.allow!(t("server.allow_prompt")).then(setServerStatus, refreshServer);
  };
  // A local party and its server are one (DUB-50): closing the lobby or stopping the server ends both.
  const localOpen = hostMode === "local" && inSession(lobby?.status);
  const ending = useRef<Promise<void> | null>(null);
  const endParty = async () => {
    const end = (async () => {
      // The lobby first, so the players hear it's over.
      await platform.host?.leave?.();
      if (hostMode === "local") await platform.server?.stop();
    })();
    ending.current = end;
    try { await end; } finally { ending.current = null; refreshServer(); }
  };
  // One that ended by itself takes its server with it.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !localOpen && !ending.current) void platform.server?.stop().then(refreshServer);
    wasOpen.current = localOpen;
  }, [localOpen, platform.server, refreshServer]);
  // Its tab goes with it.
  const serverGone = place === "server" && !!serverStatus && !serverOn;
  useEffect(() => { if (serverGone) setPlace("lobby"); }, [serverGone]);
  // The server of the last try to host.
  const [hostTried, setHostTried] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const saver: Saver = useRef(null);
  const [partyProject, setPartyProject] = useState<string | null>(null);
  // The one the party's game is of: the lobby can have the next one already (DUB-213).
  const [played, setPlayed] = useState<string | null>(null);
  // The project open in the editor (inside Projects).
  const [editing, setEditing] = useState<Project | null>(null);
  // The project being dubbed alone (DUB-11).
  const [dubbing, setDubbing] = useState<Project | null>(null);
  // A project with takes from before asks to start over or carry on (Jakub, 17 Dec 03:51).
  const [leavingTo, setLeavingTo] = useState<Place | "setup" | null>(null);
  // Closing the window asks first (DUB-114).
  const [quitting, setQuitting] = useState(false);
  // Each time recording opens is a new round; the one exported has no takes to lose.
  const [round, setRound] = useState(0);
  const recordingOpen = place === "record" || place === "dub";
  useEffect(() => { if (recordingOpen) setRound((n) => n + 1); }, [recordingOpen]);
  // Leaving Record asks first (DUB-26).
  const [leavingRecord, setLeavingRecord] = useState<Place | null>(null);
  // Leaving by the title bar's Back or Forward: asked first, then history moves (DUB-28).
  const byBack = useRef<"back" | "forward" | null>(null);
  // The last save of the relay and link base, so hosting starts after it (DUB-37).
  const saving = useRef<Promise<unknown> | null>(null);
  const leftRecord = useRef(false);
  // Where Settings' Back goes.
  // Back between views and the window's history (DUB-25); go is defined below the early return.
  const goRef = useRef<(p: Place) => void>(() => {});
  const leaveRef = useRef<(p: Place | "setup") => void>(() => {});
  // The editor is a view of its own, so Back closes it (Jakub, 17 Dec 02:02: its footer back went).
  const edited = useRef(new Map<string, Project>());
  if (editing) edited.current.set(editing.id, editing);
  // Still being edited until Projects is open: Back in Settings leads to its editor (Jakub, 2 Jan).
  const stillEdited = useRef<Project | null>(null);
  if (editing) stillEdited.current = editing; else if (place === "projects") stillEdited.current = null;
  // Every project's latest row: one whose lines are being found again isn't opened (Jakub, 24 Dec).
  const known = useRef(new Map<string, Project>());
  // The project the party is recording can't be changed until that ends (Jakub, 24 Dec), nor can a player's copy of it
  // (Jakub, 2 Jan: "Player should not be able to edit project on which the game is running!").
  const recorded = inSession(lobby?.status) && lobby?.recording ? partyProject : null;
  const playedCopy = live && player.recording ? player.origin : undefined;
  const isRecorded = (p: Project) => p.id === recorded || (!!playedCopy && p.origin === playedCopy);
  const pickedNow = useRef<string | null>(null);
  pickedNow.current = recorded ? null : partyProject;
  const canEdit = (id: string) => (known.current.get(id)?.state ?? "ready") === "ready" && id !== recorded && !(known.current.has(id) && isRecorded(known.current.get(id)!));
  // Notifications (DUB-81): what happens in the party, to projects, downloads and exports, for the bell on every screen.
  const [notes] = useState(createNotes);
  // Deleted projects, or ones not in the projects folder now: Back and Forward skip their editor (DUB-160).
  const [gone, setGone] = useState<string[]>([]);
  // One is being made: an update would stop it (DUB-213), and so would closing the app. One that was ready is being changed.
  const [making, setMaking] = useState<Work[]>([]);
  const wasReady = useRef(new Set<string>());
  const lookIfMaking = useCallback(() => {
    const now: Work[] = [];
    for (const p of known.current.values()) {
      if (p.state === "ready") wasReady.current.add(p.id);
      if (p.state === "downloading" || p.state === "copying" || p.state === "finding") now.push({ name: p.name, kind: wasReady.current.has(p.id) ? "edited" : "made" });
    }
    setMaking((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
  }, []);
  const listed = useCallback((ids: string[]) => {
    for (const id of known.current.keys()) if (!ids.includes(id)) { known.current.delete(id); notes.projectGone(id); }
    lookIfMaking();
    const missing = [...edited.current.keys()].filter((id) => !ids.includes(id));
    setGone((was) => (was.join() === missing.join() ? was : missing));
    // The party's is deleted: its players don't see it any more either (DUB-216).
    const party = pickedNow.current;
    if (party && !ids.includes(party)) { setPartyProject(null); onCast([]); }
  }, [lookIfMaking, onCast, notes]);
  // The host ended a game: recording is over for everyone, and Result exports it (Jakub, 17 Dec 21:26).
  const [ended, setEnded] = useState(false);
  const hosting = lobby && inSession(lobby.status) ? lobby : null;
  // Recording with players (DUB-12): the host's Progress page, and Record for the host's own characters.
  const partyRecording = !!hosting?.recording;
  useEffect(() => { if (partyRecording) setPlayed(partyProject); }, [partyRecording, partyProject]);
  const playerRecording = playing && live && !!player.recording;
  const partyResult = (partyRecording || ended) && !!hosting;
  const resultComing = useGameOver(player);
  const recordShows = !!dubbing || partyRecording || playerRecording;
  const dubShows = playerRecording || (partyRecording && !!dubbing);
  // An older notification can lead to the Result of a game that is over. A party's game has none until its recording ends
  // (Jakub, 26 Dec: "you can now go to result screen before you finish recording").
  const resultShows = (!!platform.exporter && (partyRecording ? ended : partyResult || (!live && !!dubbing))) || (playing && resultComing);
  // Back and Forward know a lobby from the choice of modes, though both are the same place: a lobby that is closed is
  // skipped (Jakub, 26 Dec: "is it also the case for non-existing lobbies?").
  const lobbyShown = playing || !!hosting || solo;
  const hasView: Partial<Record<string, boolean>> = {
    lobby: (playing && live) || !!hosting || solo, play: !lobbyShown, server: serverOn, record: recordShows, dub: dubShows, result: resultShows,
  };
  const nav = useBackNav<string>(editing ? `edit:${editing.id}` : place === "lobby" && !lobbyShown ? "play" : place, (v) => {
    const p = v.startsWith("edit:") ? edited.current.get(v.slice(5)) : undefined;
    if (p && !canEdit(p.id)) { leftRecord.current = false; setEditing(null); setPlace("projects"); }
    else if (p) { leftRecord.current = false; setPlace("projects"); setEditing(p); } else if (!v.startsWith("edit:")) goRef.current(v as Place);
  }, (v) => (v.startsWith("edit:") ? gone.includes(v.slice(5)) : hasView[v] === false));
  const onDirty = useCallback((d: boolean) => setUnsaved(d), []);
  const [sidebarOpen, setSidebarOpen] = useState(startsOpen);
  const toggleSidebar = () => setSidebarOpen((o) => !o);
  useEffect(() => { platform.profile.load().then((p) => {
    // First launch: the wizard starts in the computer's language.
    if (!p && platform.language && !platform.language.load()) setLanguage(knownLanguage(platform.language.system()));
    setProfile(p);
  }, (e) => setLoadError(t("app.settings_unreadable", { reason: reason(e) }))); }, [platform]);
  useEffect(() => platform.host?.subscribe(setLobby), [platform]);
  useEffect(() => { if (profile) showLook(profile.theme, profile.colours); }, [profile]);
  // New project, open or closed while the models it waits for download (DUB-173).
  const [adding, setAdding] = useState(false);
  const draft = useRef<Draft | null>(null);
  const openNew = useRef(() => {});
  const notify = useCallback<Notify>(({ to, ...note }, seen) => {
    if (to === "models" && draft.current?.waited) {
      const { place: now, editing: open, adding: shown } = at.current;
      return notes.add({ ...note, action: { label: t("app.new_project"), run: () => openNew.current() } }, now === "projects" && !open && shown);
    }
    if (to === "models") to = "settings";
    notes.add(to ? { ...note, opens: to, action: { label: to === "record" ? t("nav.progress") : backName(to, true), run: () => goRef.current(to) } } : note, seen);
  }, [notes]);
  const at = useRef<{ place: Place; editing: string | null; adding: boolean }>({ place, editing: null, adding });
  at.current = { place, editing: editing?.id ?? null, adding };
  useEffect(() => {
    let was: LobbyView | null = null;
    return platform.host?.subscribe((v) => {
      // Closing the lobby yourself isn't news.
      const game = gameOn.current;
      // Alone, only this leads back to the game from another view.
      const back: Place = was?.recording ? "record" : "result";
      const goOn = game && !GAME.includes(at.current.place) ? { action: { label: backName(back, false), run: () => goRef.current(back) } } : {};
      if (was && inSession(was.status) !== inSession(v.status)) notes.partyOver();
      if (was && was.status !== "idle" && !game) {
        const gone = freed(was, v);
        if (gone.length) setLeft((l) => [...l.filter((x) => !gone.some((g) => g.name === x.name)), ...gone]);
      }
      if (!inSession(v.status) || v.recording) setLeft([]);
      // The lobby would cancel the game.
      if (v.recording && !was?.recording) notes.gone("lobby");
      if (!ending.current) hostNotes(was, v, game, localParty.current, (c) => characters.current.get(c) ?? "").forEach((n) => {
        const to = !inSession(v.status) ? goOn : onProgress(n) ? { to: "record" as const } : v.recording ? {} : { to: "lobby" as const };
        notify({ ...n, party: true, ...to }, onProgress(n) ? at.current.place === "record" : at.current.place === "lobby" && !game && !isUrgent(n));
      });
      was = v;
    });
  }, [platform.host, notify, notes]);
  useEffect(() => {
    let was: PlayerView | null = null;
    return platform.player?.subscribe((v) => {
      if (was && isLive(was.status) !== isLive(v.status)) notes.partyOver();
      playerNotes(was, v).forEach((n) => {
        const { to, label } = playerNoteOpens(n, v);
        const run = () => { if (to === "dub") setOpenLine(lostLine(n)); goRef.current(to); };
        notify({ ...n, party: true, opens: to, action: isLive(v.status) ? { label, run } : undefined }, saidThere(n, at.current.place, v) || (n.key === "game" ? GAME.includes(at.current.place) : at.current.place === to && !isUrgent(n)));
      });
      savedSince(was, v).forEach(notes.drop);
      was = v;
    });
  }, [platform.player, notify, notes]);
  useNotesOfGone(notes, recordShows, resultShows);
  const openEditor = useRef<(p: Project) => void>(() => {});
  useEffect(() => {
    const port = platform.projects;
    if (!port) return;
    port.list().then((all) => all.forEach((p) => { if (!known.current.has(p.id)) known.current.set(p.id, p); })).then(lookIfMaking, () => {});
    return port.subscribe((p) => {
      const note = projectNote(known.current.get(p.id), p);
      known.current.set(p.id, p);
      lookIfMaking();
      if (!note) return;
      const { place: now, editing: open } = at.current;
      notify(note.kind === "ok" ? { ...note, action: { label: t("common.edit"), run: () => openEditor.current(p) } } : { ...note, to: "projects" }, now === "projects" && (!open || open === p.id));
    });
  }, [platform.projects, notify, lookIfMaking]);
  // A project file opened from the file manager is imported in Projects (DUB-124).
  const fileWaiting = useRef(() => {});
  useEffect(() => platform.projects?.onFileWaiting?.(() => fileWaiting.current()), [platform.projects]);
  // The party of a link that opened the app, filled in on Play until you're in a party (DUB-201).
  const [invite, setInvite] = useState<Invite | null>(null);
  const invited = useRef<(to: Invite) => void>(() => {});
  useEffect(() => platform.partyLinks?.onOpened((link) => {
    const party = readPartyLink(link);
    if (party) setInvite((was) => ({ ...party, n: (was?.n ?? 0) + 1 }));
  }), [platform.partyLinks]);
  useEffect(() => { if (live) setInvite(null); }, [live]);
  // The exported video to play in Library, from its notification.
  const [watch, setWatch] = useState<string | null>(null);
  const exported = useExport({ exporter: platform.exporter, notify, shown: () => at.current.place === "result", round,
    onWatch: platform.videos ? (folder) => { setWatch(folder); goRef.current("videos"); } : undefined });

  const { restore } = exported;
  // The game's export goes along when the Library folder's videos are moved (DUB-217).
  const moved = useRef(exported.movedTo);
  moved.current = exported.movedTo;
  const videos = useMemo(() => platform.videos && followMoves(platform.videos, (v, l) => moved.current(v, l)), [platform.videos]);

  const save = async (d: ProfileDraft) => setProfile(await platform.profile.save(d));
  // From Settings and setup, a new name is told to the party that is open too (DUB-217).
  const saveAndTell = async (d: ProfileDraft) => {
    await save(d);
    if (d.name === profile?.name) return;
    if (hostingNow) void platform.host?.rename?.(d.name);
    if (live) void platform.player?.rename?.(d.name);
  };

  // In-app updates (DUB-37): asked once per start, after the setup wizard.
  const [update, setUpdate] = useState<UpdateOffer | null>(null);
  // Kept after Later: hosting online needs the latest version (DUB-206).
  const [newer, setNewer] = useState<UpdateOffer | null>(null);
  const lookForUpdate = async () => {
    const offer = await platform.updates?.check().catch(() => null) ?? null;
    if (offer) { setNewer(offer); setUpdate(offer); }
    return offer;
  };
  // Whether the Host card on Online is still there when the answer comes.
  const canHostOnline = useRef(false);
  canHostOnline.current = place === "lobby" && hostMode === "online" && !live && !solo;
  /** Update was pressed: its window opens also in a lobby, and says what that loses. */
  const [wantsUpdate, setWantsUpdate] = useState(false);
  // While a game is recorded the app can't be updated, and the notification says so until it ends (DUB-222).
  const recordingOn = recordingOpen || playerRecording || (partyRecording && !ended);
  const updateNote = (offer: UpdateOffer) => ({
    text: t(recordingOn ? "app.update_waits" : "app.update_available", { version: offer.version, current: offer.current }),
    action: { label: t("app.update"), disabled: recordingOn, run: () => { setWantsUpdate(true); setUpdate(offer); } },
  });
  // Later keeps it under the bell.
  const updateLater = () => {
    const offer = update!;
    setUpdate(null);
    setWantsUpdate(false);
    notify({ kind: "info", title: t("update.title"), key: "update", ...updateNote(offer) }, true);
  };
  useEffect(() => {
    // Nor does its window wait for the recording to end, and open by itself over Result.
    if (recordingOn && update) updateLater();
    else if (newer) notes.change("update", updateNote(newer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingOn, update]);
  const checked = useRef(false);
  const settled = !!profile && !setup;
  // Not under the setup wizard: it waits.
  useEffect(() => { if (settled && invite) invited.current(invite); }, [settled, invite]);
  useEffect(() => {
    if (!settled || checked.current || !platform.updates) return;
    checked.current = true;
    void lookForUpdate();
  }, [settled, platform.updates]);

  // The app crashed while a party was open: the server still has it for a few minutes (DUB-148).
  const [leftOpen, setLeftOpen] = useState<LeftParty | null>(null);
  // The server didn't say whether it is: asked again until it does (DUB-220).
  const [leftUnknown, setLeftUnknown] = useState<LeftParty | null>(null);
  // Or a game was played alone, or its party is gone meanwhile (DUB-151).
  const [leftGame, setLeftGame] = useState<LeftGame | null>(null);
  const askedLeft = useRef(false);
  useEffect(() => {
    if (!settled || askedLeft.current) return;
    askedLeft.current = true;
    void (async () => {
      const party = await platform.host?.leftOpen?.().catch(() => null) ?? null;
      if (party?.answered === false) { setLeftUnknown(party); notes.add(mayBeOpen(party)); } else setLeftOpen(party);
      setLeftGame(await takes?.left?.().catch(() => null) ?? null);
    })();
  }, [settled, platform.host, takes, notes]);
  useEffect(() => { if (live || hostingNow) setLeftOpen(null); }, [live, hostingNow]);
  // Hosting another one closes it.
  useEffect(() => { if (hostingNow) { setLeftUnknown(null); notes.drop(LEFT_PARTY); } }, [hostingNow, notes]);
  useEffect(() => {
    if (!leftUnknown) return;
    let timer: ReturnType<typeof setTimeout>;
    let on = true;
    const ask = (tries: number) => {
      timer = setTimeout(() => void platform.host!.leftOpen!().catch(() => leftUnknown).then((party) => {
        if (!on) return;
        if (party?.answered === false) return ask(tries + 1);
        setLeftUnknown(null);
        notes.drop(LEFT_PARTY);
        setLeftOpen(party);
        // It's gone: its game goes on alone.
        if (!party) void takes?.left?.().then(setLeftGame, () => {});
      }), askAgainIn(tries));
    };
    ask(0);
    return () => { on = false; clearTimeout(timer); };
  }, [leftUnknown, platform.host, notes, takes]);
  const openLeft = useRef<(left: LeftParty) => void>(() => {});
  // Its game goes on where it was: being recorded, or on Result.
  const [resumed, setResumed] = useState<Partial<Reopened> | null>(null);
  const reopen = (left: LeftParty) => {
    notes.drop(LEFT_PARTY);
    setLeftOpen(null);
    setSolo(false);
    setHostMode(left.local ? "local" : "online");
    setPartyProject(left.project);
    setPlayed(left.project);
    setPlace("lobby");
    setResumed({});
    platform.host!.reopen!().then((party) => { setHasTakes(true); setResumed(party); refreshServer(); }, (e) => { setResumed(null); setLeftOpen(left); notify({ kind: "err", title: t("app.cant_open_party", { reason: reason(e) }), key: "reopen" }); });
  };
  const goOn = async (left: LeftGame) => {
    setLeftGame(null);
    try {
      const project = (await platform.projects!.list()).find((p) => p.id === left.project);
      if (!project) return;
      const ended = await takes!.goOn!(left.id);
      setSolo(true);
      setPartyProject(project.id);
      setDubbing(project);
      setPlace(ended ? "result" : "record");
    } catch (e) {
      notify({ kind: "err", title: t("app.cant_open_game", { reason: reason(e) }), key: "reopen" });
    }
  };

  // A player goes to Progress when the host starts recording (Jakub, 17 Dec 17:13: "nothing happens for the browser guy";
  // 18 Dec 12:52: "should also start in it").
  // Unsaved changes are asked about before you're taken there (DUB-219).
  const takeTo = useRef<(p: Place) => void>(setPlace);
  const playerStarted = inLobby(player) && live && !!player.recording;
  useEffect(() => { if (playerStarted) takeTo.current("record"); }, [playerStarted]);
  // And to Result once the dubbed video starts coming (Jakub, 17 Dec 20:57: "the players do not see the final result").
  // Leaving the party isn't the game ending (found in DUB-36: Leave the party during recording opened Result).
  useOpensResult(resultComing && live, player.hostInLobby, () => takeTo.current("result"));
  const gameEnd = useGameEnd(player);
  // The party is over: the lobby says so, unless the dubbed video is all in to watch (DUB-115).
  useEffect(() => {
    if (player.status === "ended") setPlace((p) => (p === "record" || p === "dub" || (p === "result" && !resultComing) ? "lobby" : p));
  }, [player.status, resultComing]);
  // The host cancelled the game: back to the lobby (DUB-62).
  const cancelled = !!player.cancelled && live;
  // Nothing comes of the game: the host is back in the lobby, and so are the players (DUB-220).
  const nothing = nothingComes(player);
  useEffect(() => { if (nothing) setPlace((p) => (p === "result" ? "lobby" : p)); }, [nothing]);
  useEffect(() => { if (cancelled) setPlace((p) => (p === "record" || p === "dub" || p === "result" ? "lobby" : p)); }, [cancelled]);
  const inGame = place === "record" || place === "dub" || place === "result";
  useTellLobby(platform.player, !inLobby(player) || !live ? null : inGame ? false : place === "lobby" ? true : null);

  // The party's script, for the host's Progress page (DUB-12).
  const recordingNow = !!lobby?.recording && inSession(lobby?.status);
  // The players hear when the host is back in the lobby after a game (DUB-138).
  useTellLobby(platform.host, !hostingNow || live || resumed ? null : inGame ? false : place === "lobby" && !recordingNow ? true : null);
  useForgetOnceGone(recordingNow || playerStarted, place === "record" || place === "dub", nav.forget);
  const [partyScript, setPartyScript] = useState<Script | null>(null);
  useEffect(() => {
    if (!recordingNow || !partyProject || !platform.projects) return;
    let on = true;
    platform.projects.script(partyProject).then((sc) => on && setPartyScript(sc), () => {});
    return () => { on = false; };
  }, [recordingNow, partyProject, platform.projects]);
  // The host hears when the last line is in, wherever they are (DUB-138); Progress says it itself.
  const allDone = recordingNow && everyoneDone(lobby!, partyScript);
  useEffect(() => {
    if (allDone) notify({ kind: "ok", title: t("app.everyone_done"), text: t("app.end_for_video"), key: "done", party: true, to: "record" }, at.current.place === "record");
  }, [allDone, notify]);
  // Nor over Progress, once it's opened after the last line (DUB-220).
  useEffect(() => { if (place === "record") notes.list().forEach((n) => { if (n.key === "done" && !n.read) notes.read(n.id); }); }, [place, allDone, notes]);
  // In a party the host records only the characters they kept (Jakub, 17 Dec 17:13: "the host got all of them anyway").
  const mine = (lobby?.cast ?? []).filter((c) => c.part.kind === "host").map((c) => c.id).join(",");
  // The store with only `script` changed: its other methods stay, whether it is a class or a plain object.
  const hostsOwn = useMemo(() => platform.projects && Object.assign(Object.create(platform.projects) as Omit<ProjectsPort, "saveScript">, {
    script: async (id: string) => {
      const sc = await platform.projects!.script(id);
      const keep = new Set(mine.split(","));
      return { ...sc, lines: sc.lines.filter((l) => keep.has(l.character ?? "")) };
    },
  }), [platform.projects, mine]);
  // Back and Forward don't lead to the Result of a game that is over.
  const [gamesOver, setGamesOver] = useState(0);
  const { forget } = nav;
  useEffect(() => { if (gamesOver) forget(); }, [gamesOver, forget]);
  useEffect(() => {
    if (resumed?.game === undefined || !hostingNow) return;
    setResumed(null);
    if (!resumed.game) return;
    if (resumed.game === "ended") setEnded(true);
    if (resumed.exported && partyProject) void restore(partyProject, resumed.exported);
    setPlace(resumed.game === "ended" ? "result" : "record");
  }, [resumed, hostingNow, partyProject, restore]);
  const [starting, setStarting] = useState<(() => void) | null>(null);
  const [closing, setClosing] = useState<{ to: Hosting | null; who: string; many: number } | null>(null);
  // The project a project file is being made of.
  const [packing, setPacking] = useState<string | null>(null);
  // A game no screen leads to any more is over: the window was reloaded, or the party ended by itself after its game
  // (DUB-145). It would keep the Projects folder from changing. One that was still on goes on alone, with the takes so far
  // (DUB-148).
  const partyOn = useRef<boolean | null>(null);
  const gameOn = useRef(false);
  useEffect(() => {
    if (!lobby) return;
    const [was, on, game] = [partyOn.current, inSession(lobby.status), gameOn.current];
    partyOn.current = on;
    gameOn.current = partyResult;
    const project = was && lobby.status === "closed" && game && known.current.get(played ?? "");
    if (project) {
      setDubbing(project);
      setPlace((p) => (p !== "lobby" && p !== "server" ? p : ended ? "result" : "record"));
      setEnded(false);
    }
    else if (!dubbing && (was === null ? !(on && lobby.recording) : was && !on)) void takes?.end?.().catch(() => {});
  }, [lobby, dubbing, partyResult, played, ended, takes]);
  // Who closing the lobby disconnects, and a cancelled game sends back to it (DUB-62).
  const inIt = (hosting?.players ?? []).filter((p) => p.connected).map((p) => p.name);
  const playersIn = andPeople(inIt);
  // What closing the window loses (DUB-114): the drawn Close and the system's ask first, only while there is something.
  const isExported = !partyRecording && !exported.running && exported.done?.round === round;
  const notExported = (partyResult || !!dubbing) && !isExported;
  // The players' count too, also once one who recorded has left.
  const castTakes = !!hosting && [...(lobby?.cast ?? []), ...(lobby?.played ?? [])].some((c) => (c.kept ?? 0) + (c.takes ?? 0) > 0);
  const castRecorded = partyRecording && castTakes;
  useEffect(() => { if (castRecorded) setHasTakes(true); }, [castRecorded]);
  const takesLost = notExported && (hasTakes || castTakes || !!exported.running);
  // What a crash leaves of a game alone goes on where it was, unless it's exported (DUB-151).
  const [onResult, setOnResult] = useState(false);
  useEffect(() => { if (place === "record" || place === "result") setOnResult(place === "result"); }, [place]);
  const alone = !!dubbing && !inSession(lobby?.status);
  // A party's game too, for when the party is opened again (DUB-216).
  const over = alone ? onResult : ended;
  const exportedTo = isExported ? exported.done!.saved : null;
  useEffect(() => { if (alone || (partyResult && !resumed)) void takes?.stage?.(over, exportedTo).catch(() => {}); }, [alone, partyResult, resumed, dubbing, over, exportedTo, takes]);
  // Not once the party's game is exported (DUB-138).
  const losesGame = partyResult && takesLost;
  const unsavedHere = (place === "settings" || !!editing) && unsaved && !setup;
  // Who the dubbed video wouldn't reach any more (DUB-219).
  const lacking = (hosting?.players ?? []).filter((p) => hosting?.getting?.some((g) => g.peer === p.peer)).map((p) => p.name);
  const noVideo = lacking.length > 0 && t("app.no_video", { names: andPeople(lacking), n: lacking.length });
  const exporting: Work[] = [...(exported.running?.name ? [{ name: exported.running.name, kind: "exported" as const }] : []), ...(packing ? [{ name: packing, kind: "exported" as const }] : [])];
  const unsavedProject = editing && unsaved && !setup ? editing.name : undefined;
  const lost = [playersIn && t("app.will_disconnect", { names: playersIn, n: inIt.length }), noVideo, takesLost && !exported.running?.name && t("app.takes_lost"),
    playerRecording && t("app.leaves_recording"), losesWork([...exporting, ...making])].filter(Boolean).join(" ");
  const losing = !!lost || unsavedHere;
  // The first take is being recorded: what is said so far is one.
  const recordingHere = !!dubbing && recordingOpen;
  const takeNow = () => { const on = !!going.current?.on(); if (on) setHasTakes(true); return on; };
  const askToClose = useCallback(() => { setClosing(null); setLeavingRecord(null); setLeavingTo(null); byBack.current = null; setQuitting(true); }, []);
  const w = platform.window;
  const close = () => (takeNow() || losing ? askToClose() : w?.close());
  const closeRef = useRef(close);
  closeRef.current = close;
  const holds = losing || recordingHere;
  useEffect(() => (holds ? w?.holdClose(() => closeRef.current()) : undefined), [holds, w]);
  useEffect(() => { if (!losing) setQuitting(false); }, [losing]);
  const frame: WindowPort | undefined = w && {
    system: w.system,
    minimise: () => w.minimise(),
    toggleMaximise: () => w.toggleMaximise(),
    holdClose: (ask) => w.holdClose(ask),
    onMaximised: w.onMaximised && ((heard) => w.onMaximised!(heard)),
    close: () => closeRef.current(),
  };
  const quit = { onNo: () => setQuitting(false), onYes: () => { setQuitting(false); w?.close(); } };
  const quitDialog = !quitting || !losing ? null : lost
    ? <ConfirmDialog kind="warn" title={t("app.close_app")} yes={t("app.close_app_yes")} no={t("common.cancel")} {...quit}>{lost}{unsavedHere && ` ${unsavedProject ? losesWork([{ name: unsavedProject, kind: "edited" }]) : t("app.unsaved_lost")}`}</ConfirmDialog>
    : <LeaveDialog project={unsavedProject} onStay={quit.onNo} onLeave={quit.onYes} onSave={() => { setQuitting(false); void saver.current?.().then((ok) => { if (ok) w?.close(); }); }} />;
  if (loadError) return <Stopped window={platform.window}>{loadError}</Stopped>;
  if (profile === undefined) return null;
  if (profile === null || setup) {
    const showTheme = (t: Theme) => showLook(t, profile?.colours ?? { light: {}, dark: {} });
    return <NotifyProvider value={notify}><SetupWizard profile={profile} save={saveAndTell} window={frame} onTheme={showTheme}
      onDone={() => setSetup(false)}
      onLanguage={platform.language?.save}
      onCancel={profile ? () => { showTheme(profile.theme); setSetup(false); } : undefined}
      mic={platform.mic ? mic : undefined} onMic={setAudioShown} projects={platform.projects} edited={stillEdited.current?.name} videos={videos} picker={platform.picker} clipboard={platform.clipboard} speech={platform.speech} />{quitDialog}</NotifyProvider>;
  }

  // Host party on the Host card (DUB-36): the lobby opens at once and says when the code comes.
  // A new relay or link base is saved first, or the host reads the old one (Jakub, 18 Dec 03:56: "copy link doesnt
  // take into account browser link base").
  const host = (relayUrl: string) => {
    setSolo(false);
    setHostTried(relayUrl);
    const start = () => void platform.host?.start(relayUrl);
    if (saving.current) void saving.current.then(start);
    else start();
    setPlace("lobby");
  };
  // Online only with the latest version, which may have come out since the app started (DUB-206). No lobby opens if you
  // went elsewhere while it looked.
  const hostOnline = async (relayUrl: string) => {
    if (platform.updates && (await lookForUpdate() || !canHostOnline.current)) return;
    host(relayUrl);
  };
  // On Local the server starts first (DUB-50); why it couldn't goes back to the card.
  const hostLocal = async () => {
    await ending.current?.catch(() => {});
    const s = await platform.server!.start(Number(port), true);
    setServerStatus(s);
    // Only when it was blocked already: a new app macOS asks about by itself.
    if (s.blocked === "app" && platform.server!.allow) setAllowing(true);
    host(localUrl(s));
  };
  const pickWhere = (h: Where) => {
    setHostMode(h);
    platform.hosting?.save(h as Hosting);
  };
  // Closing the lobby with people in it warns first (Jakub, 17 Dec 21:27).
  const closeLobby = () => {
    const who = (lobby?.players ?? []).filter((p) => p.connected).map((p) => p.name);
    if (inSession(lobby?.status) && (who.length || losesGame || noVideo)) setClosing({ to: null, who: andPeople(who), many: who.length });
    else void endParty();
  };
  const keepRelay = (relayUrl: string, webUrl: string) => {
    const p: Promise<unknown> = save({ name: profile.name, relayUrl, webUrl, theme: profile.theme, colours: profile.colours }).catch(() => {}).finally(() => { if (saving.current === p) saving.current = null; });
    saving.current = p;
  };
  // Name in the lobby (DUB-36): the party hears it first; outside a party it is just saved.
  const renameHost = (name: string) => {
    if (inSession(lobby?.status) && platform.host?.rename) void platform.host.rename(name);
    else { void platform.host?.rename?.(name); void save({ name, relayUrl: profile.relayUrl, webUrl: profile.webUrl, theme: profile.theme, colours: profile.colours }).catch(() => {}); }
  };
  const party = live ? player.code : hosting?.code ?? null;
  // A local party's code is the relay's own: nobody needs it (DUB-31).
  const partyName = party !== null && !live && hostMode === "local" ? "" : party;

  // Every game starts clean: the last one's takes go (Jakub, 17 Dec 22:24). Rejoining a running round doesn't
  // come through here, so it keeps them.
  const fresh = async (id: string | null, then: () => void) => {
    try {
      if (id) await takes?.start?.(id);
    } catch (e) {
      // The last game stays (DUB-148).
      return notify({ kind: "err", title: t("app.cant_start", { reason: reason(e) }), key: "start" });
    }
    exported.forget();
    setHasTakes(false);
    then();
  };
  // Asks first when that loses takes nobody exported (DUB-148).
  const startFresh = (id: string | null, then: () => void) => {
    const start = () => void fresh(id, then);
    if (takesLost) setStarting(() => start);
    else start();
  };
  // The game is over: its takes go, and Result with them (DUB-79).
  const endGame = () => {
    void takes?.end?.().catch(() => {});
    setDubbing(null);
    setEnded(false);
    exported.forget();
  };
  // Recording ends for everyone, and Result has the game.
  const endRecording = async () => { setEnded(true); await platform.host?.endRecording?.(); };
  const endFromRecording = platform.exporter ? () => { void endRecording(); setPlace("result"); } : undefined;
  const dubAlone = takes && platform.mic ? (p: Project) => startFresh(p.id, () => { setDubbing(p); setPlace("record"); }) : undefined;
  const startRecording = platform.host?.startRecording ? () => startFresh(partyProject, () => { void platform.host!.startRecording!(); setEnded(false); setDubbing(null); setPlace("record"); }) : undefined;
  const recordOwn = async () => {
    const p = (await platform.projects?.list())?.find((x) => x.id === partyProject);
    if (p) { setDubbing(p); setPlace("dub"); }
  };
  // Finish goes back to Progress; Back from there then goes where it did before.
  const toProgress = () => (nav.previous === "record" ? nav.back() : setPlace("record"));
  const ownRecord = platform.projects && takes && platform.mic && dubbing
    ? <RecordScreen key={dubbing.id} going={going} party={partyRecording} host={partyRecording && endFromRecording ? { playersLeft: playersLinesLeft(hosting!), end: endFromRecording, waiting: waitingTakes(hosting!).map((m) => m.text).join(" "), taking: takingNow(hosting!) } : undefined}
        project={dubbing} projects={partyRecording && hostsOwn ? hostsOwn : platform.projects} takes={takes} mic={platform.mic} beep={platform.beep}
        deviceId={mic.device} deviceName={mic.name} onMic={mic.choose} onDone={() => { if (partyRecording) toProgress(); else go(platform.exporter ? "result" : "lobby", true); }} />
    : null;

  const removePlayer = (peer: number) => void platform.host?.remove(peer);

  let content;
  switch (place) {
    case "lobby": {
      // Play (DUB-36): a party you're in comes first; then your own lobby, Singleplayer, or the three cards.
      const lobbyCommon = { clipboard: platform.clipboard, onRemove: removePlayer, projects: platform.projects,
        project: partyProject, onProject: setPartyProject, mic: platform.mic ? mic : undefined, exporting: exported.running ? doing(exported.running) : undefined, left, ...castProps };
      content = playing && (live || !hosting)
        ? <PlayerLobby view={player} closesAt={partyClosesAt} mic={mic} clipboard={platform.clipboard} address={player.code ? undefined : platform.joinServer?.load() ?? undefined}
            downloads={downloads} onUseThis={() => void platform.player?.join(player.code, player.name, platform.joinServer?.load() || profile.relayUrl || online || "")}
            onAgain={() => { setLeftEnded(true); setGamesOver((n) => n + 1); }} onRecord={() => go("dub")} onLeave={() => { void platform.player?.leave(); }}
            cancelled={gameEnd.cancelled} onWantClips={platform.player?.wantClips && (() => void platform.player!.wantClips!())}
            onRename={platform.player?.rename ? (n) => void platform.player!.rename!(n) : undefined} />
        : hosting
          ? <LobbyScreen view={hosting} closesAt={lobbyClosesAt} mode={hostMode} name={hosting.name || profile.name} {...lobbyCommon}
              server={serverStatus} onAllow={askToAllow} onClose={closeLobby}
              onStartRecording={startRecording} onRename={renameHost} nameError={hosting.renameError} />
          : solo
            ? <LobbyScreen view={{ status: "idle", code: null, joinLink: null, players: [] }} mode="solo" name={profile.name} {...lobbyCommon}
                onClose={() => setSolo(false)} onDubAlone={dubAlone} onRename={renameHost} />
            : <PlayScreen profile={profile} clipboard={platform.clipboard} hostWhere={hostMode} onHostWhere={pickWhere} defaultRelay={platform.defaultRelay} defaultWeb={platform.defaultWeb}
                here={serverStatus?.here} port={port} onPort={setPort} onHostLocal={platform.server ? hostLocal : undefined}
                hostView={lobby} hostTried={hostTried} onHost={hostOnline} onUpdate={newer ? () => setUpdate(newer) : undefined} onRelay={keepRelay}
                player={player} invite={invite ?? undefined} join={{ initial: platform.joinServer?.load() || profile.relayUrl || online || "", online }}
                onJoin={platform.player ? (code, name, server) => { platform.joinServer?.save(server === online ? "" : server); void platform.player!.join(code, name, server); } : undefined}
                onSolo={dubAlone ? () => setSolo(true) : undefined} />;
      break;
    }
    case "record":
      content = playerRecording
        ? <PlayerProgress view={player} own={platform.player && { player: platform.player, roles: player.roles, kept: player.kept, takes: partyTakes, code: player.code }} onRecord={() => go("dub")} />
        : partyRecording
        ? <SessionScreen view={hosting!} script={partyScript} hostName={hosting!.name || profile.name} onRecord={() => void recordOwn()}
            own={partyProject && hostsOwn && takes ? { project: partyProject, projects: hostsOwn, takes: takes } : undefined}
            onEnd={endFromRecording} onCancel={() => go("lobby")} onRemove={removePlayer} />
        : ownRecord;
      break;
    case "dub":
      content = playerRecording && platform.player && platform.mic
        ? <PartyRecord view={player} open={openLine} onOpened={() => setOpenLine(null)} player={platform.player} roles={player.roles} kept={player.kept} takes={partyTakes} code={player.code} mic={platform.mic} beep={platform.beep} deviceId={mic.device} deviceName={mic.name} onMic={mic.choose} onLastKept={gameEnd.onLastKept}
            onDone={toProgress} />
        : ownRecord;
      break;
    case "result": {
      if (playing && (live || resultComing) && platform.player) {
        // A player watches what the host sent (DUB-14), also once the party ended (DUB-115).
        content = <ResultScreen view={player} player={platform.player} downloads={downloads} ended={gameEnd.ended} onLobby={() => go("lobby")} />;
        break;
      }
      // The host exports the party's project, or the one dubbed alone (DUB-13).
      const id = partyResult ? played : dubbing?.id ?? null;
      content = id && platform.exporter
        ? <ExportScreen key={id} project={id} exporter={platform.exporter} game={exported} picker={platform.picker} speech={platform.speech} sharing={partyResult && (hosting?.players.length ?? 0) > 0} arrived={hosting?.resultSent} notSent={hosting?.resultFailed}
            onLobby={() => toLobby()} endsGame cast={partyResult || lobby?.status === "closed" ? lobby?.played : undefined}
            projectOffered={!!hosting?.projectOffered} offerProject={partyResult && platform.host?.offerProject ? (on) => platform.host!.offerProject!(on) : undefined} />
        : null;
      break;
    }
    case "videos": content = <main className="main"><VideosView kept={kept.videos} exports={exported.count} videos={videos} watch={watch && exported.now(watch)} onWatched={() => setWatch(null)} onRemoved={exported.gone} onSettings={() => go("settings")} /></main>; break;
    case "server":
      content = platform.server && serverStatus?.running
        ? <main className="main"><LocalServerScreen server={platform.server} clipboard={platform.clipboard} status={serverStatus}
            refresh={refreshServer} onAllow={askToAllow} losesTakes={localOpen && losesGame} plays={(name) => !!lobby?.cast?.some((c) => c.part.kind === "player" && c.part.name === name)}
            onStop={() => { if (!localOpen) return platform.server!.stop().then(refreshServer); if (partyResult) endGame(); return endParty(); }} /></main>
        : null;
      break;
    case "settings": content = <main className="main"><SettingsView profile={profile} save={saveAndTell} newId={async () => setProfile(await platform.profile.newComputerId())} mic={platform.mic ? mic : undefined} onMic={setAudioShown} onDirty={onDirty} projects={platform.projects} edited={stillEdited.current?.name} videos={videos} picker={platform.picker} clipboard={platform.clipboard} speech={platform.speech} onSetup={() => (unsaved ? setLeavingTo("setup") : setSetup(true))} onLook={showLook} onLanguage={platform.language?.save} saver={saver} version={platform.version} /></main>; break;
    default: content = editing && platform.projects
      ? <EditorScreen key={editing.id} project={editing} projects={platform.projects} clipboard={platform.clipboard} sound={platform.sound} speech={platform.speech} onDirty={onDirty} saver={saver} onBack={() => go("projects")} />
      : <main className="main"><ProjectsView kept={kept.projects} adding={adding} onAdding={setAdding} draft={draft} onList={listed} projects={platform.projects} onPacking={setPacking} recorded={isRecorded} picker={platform.picker} speech={platform.speech} clipboard={platform.clipboard}
          onEdit={setEditing} onOpen={(p) => openEditor.current(p)}
          // Not while a game is recorded: it's everyone's (DUB-121). Nor in someone else's party, and that says why (DUB-204).
          onHost={(p) => { if (live) return notify({ kind: "info", title: t("app.in_a_lobby"), text: t("app.leave_to_play"), key: "in a lobby", party: true, to: "lobby" }); if (!partyRecording) setPartyProject(p.id); setPlace("lobby"); }} /></main>;
  }

  // The party's one page in the sidebar (DUB-158). A player in the lobby after a game has the lobby; from anywhere else the
  // finished video is still there. The host's game lasts until Back to lobby on Result ends it.
  const inLobbyAgain = playing && live && place === "lobby";
  // Not while the lines are still being recorded alone: Finish leads there.
  const page: PartyPage = resultShows && !inLobbyAgain && (party !== null || place !== "record") ? "result" : partyRecording || playerRecording ? "record" : "lobby";
  const goNow = (p: Place) => {
    setEditing(null);
    // The choice of modes, not the singleplayer lobby left open (DUB-157).
    if (p === "play") setSolo(false);
    setPlace(p === "play" || (p === "server" && !serverOn) || (p === "record" && !recordShows) || (p === "dub" && !dubShows) || (p === "result" && !resultShows) ? "lobby" : p);
  };
  // What leaving Record ends (DUB-26): your party's recording, the party you play in, or dubbing alone.
  // The host looks at Local server with the game going on (DUB-212).
  const recordEnds = place === "server" && partyRecording ? "host" : place !== "record" && place !== "dub" ? null : playerRecording ? "player" : partyRecording ? "host" : dubbing ? "alone" : null;
  // Settings or the editor with unsaved changes asks before you leave; so does Record (DUB-26).
  // Between Progress, dubbing and Result it doesn't; nor does a player looking into the lobby.
  const endsIt = (p: Place) => !!recordEnds && p !== "record" && p !== "dub" && !(p === "server" && recordEnds === "host") && !(p === "result" && resultShows) && !(recordEnds === "player" && (p === "lobby" || p === "result"));
  takeTo.current = (p) => {
    // Nothing else is asked any more: the game is where you go.
    byBack.current = null;
    setLeavingTo((place === "settings" || editing) && unsaved && !setup ? p : null);
    if (!((place === "settings" || editing) && unsaved && !setup)) setPlace(p);
  };
  const go = (p: Place, done = false) => {
    if (leftRecord.current) { leftRecord.current = false; return goNow(p); }
    // The last game's Result is gone, and this one has none yet.
    if (p === "result" && recordEnds === "host" && !resultShows) return;
    if (endsIt(p) && !done) return setLeavingRecord(p);
    if ((place === "settings" || editing) && unsaved && (p !== place || editing)) return setLeavingTo(p);
    goNow(p);
  };
  /** Leaves once nothing more is asked: through history when Back or Forward was pressed. */
  const leaveTo = (p: Place | "setup") => {
    setUnsaved(false);
    if (p === "setup") return setSetup(true);
    if (byBack.current) { const dir = byBack.current; byBack.current = null; leftRecord.current = true; if (dir === "back") nav.back(); else nav.forward(); } else goNow(p);
  };
  const leaveRecord = () => {
    const p = leavingRecord!;
    setLeavingRecord(null);
    // Leaving the game before its end cancels it: its takes go and everyone goes back to the lobby (DUB-62).
    if (recordEnds === "host") void platform.host?.cancelGame?.();
    if (recordEnds === "player") { void platform.player?.leave(); setDubbing(null); } else endGame();
    leaveTo(p);
  };
  // Back and Forward ask first where leaving does (Record, unsaved changes), then move in history.
  const step = (dir: "back" | "forward") => {
    const v = dir === "back" ? nav.previous : nav.next;
    const to = v?.startsWith("edit:") ? "projects" : v as Place | null;
    if (to && endsIt(to)) { byBack.current = dir; setLeavingRecord(to); }
    else if ((place === "settings" || editing) && unsaved && to) { byBack.current = dir; setLeavingTo(to); }
    else if (dir === "back") nav.back(); else nav.forward();
  };
  // What Back's and Forward's hover call a view: the editor by its project's name.
  const viewName = (v: string | null) => (!v ? undefined : v.startsWith("edit:") ? edited.current.get(v.slice(5))?.name : backName(v as Place, party !== null));
  const RECORD_ENDS = {
    alone: { title: t("app.stop_dubbing"), text: t("app.game_lost"), yes: t("app.stop_dubbing_yes"), no: t("common.cancel") },
    host: { title: t("app.cancel_game"), text: [t("app.game_lost"), playersIn && t("app.back_in_lobby", { names: playersIn, n: inIt.length })].filter(Boolean).join(" "), yes: t("app.cancel_game_yes"), no: t("common.keep_recording") },
    player: leaveParty(),
  };
  goRef.current = go;
  leaveRef.current = leaveTo;
  // During a recording it waits until Projects is open.
  fileWaiting.current = () => { if (!recordEnds) go("projects"); };
  // From its notification, once nothing else is going on.
  openLeft.current = (left) => {
    if (live) notify({ kind: "info", title: t("app.in_a_lobby"), key: "in a lobby", party: true, to: "lobby" });
    else if (busy || dubbing) setLeftOpen(left);
    else reopen(left);
  };
  invited.current = ({ code }) => {
    if (live || inSession(lobby?.status)) {
      setInvite(null);
      if (code && code === (live ? player.code : lobby?.code)) return go("lobby");
      return notify({ kind: "info", title: t("app.already_in_party"), key: "invite" });
    }
    // The lobby of a party that ended is in the way.
    if (playing) { setLeftEnded(true); setGamesOver((n) => n + 1); }
    go("play");
  };
  openNew.current = () => { setAdding(true); go("projects"); };
  openEditor.current = (p) => {
    if (endsIt("projects") || ((place === "settings" || editing) && unsaved)) return go("projects");
    setPlace("projects");
    // The notification can be older than what happens to the project now.
    if (canEdit(p.id)) setEditing(p);
  };
  // Back to lobby on Result ends the game (DUB-79).
  const toLobby = () => {
    endGame();
    setGamesOver((n) => n + 1);
    go("lobby", true);
  };
  // An update waits until nothing is going on: no party, no recording, nothing being edited (DUB-37).
  const occupied = recordingOn || !!editing || unsaved || !!closing || !!leavingTo || !!leavingRecord || allowing || !!starting || quitting;
  const busy = live || inSession(lobby?.status) || occupied;

  // Every screen's title is in the middle of the top bar (Jakub, 22 Dec 20:24).
  const title = place === "record" && (playerRecording || partyRecording) ? t("nav.progress")
    : party !== null && place === "lobby" ? lobbyTitle(partyName, live ? player.hostName : hosting?.name || profile.name)
    : place === "projects" && editing ? editing.name
    : place === "record" ? t("nav.singleplayer")
    : backName(place, false);

  return (
    <NotifyProvider value={notify}>
    <Shell at={editing ? "edit" : place === "lobby" && !lobbyShown ? "play" : place} notes={notes} title={title} window={{ ...platform, window: frame }} onBack={nav.canBack ? () => step("back") : undefined} backTo={viewName(nav.previous)}
      onForward={nav.next ? () => step("forward") : undefined} forwardTo={viewName(nav.next)}
      sidebarButton={w?.system && <SidebarButton open={sidebarOpen} toggle={toggleSidebar} className="wc" />}
      // Your lobby before a party is Host a party's page (B10).
      // So is a lobby looked into while the sidebar has another page.
      sidebar={<Sidebar current={party === null ? (place === "lobby" || place === "record" || place === "dub" ? "play" : place) : place === "lobby" && page !== "lobby" ? "play" : place} go={go} party={partyName} server={serverOn}
        open={sidebarOpen} toggle={w?.system ? undefined : toggleSidebar}
        page={page} alone={!!dubbing}
        />}>
      {content}
      {allowing && localOpen && <AllowPlayersDialog onYes={allow} onNo={() => setAllowing(false)} />}
      {closing && (
        <ConfirmDialog kind="warn" title={t("app.close_lobby")} yes={t("app.close_lobby_yes")} no={t("common.cancel")} onNo={() => setClosing(null)}
          onYes={() => { setClosing(null); if (partyResult) endGame(); void endParty(); }}>
          {[closing.who && t("app.will_disconnect", { names: closing.who, n: closing.many }), noVideo, losesGame && t("app.games_takes_lost")].filter(Boolean).join(" ")}
        </ConfirmDialog>
      )}
      {leavingRecord && recordEnds && (
        <ConfirmDialog kind="warn" title={RECORD_ENDS[recordEnds].title} yes={RECORD_ENDS[recordEnds].yes} no={RECORD_ENDS[recordEnds].no} onYes={leaveRecord} onNo={() => { byBack.current = null; setLeavingRecord(null); }}>
          {RECORD_ENDS[recordEnds].text}
        </ConfirmDialog>
      )}
      {starting && (
        <ConfirmDialog kind="warn" title={t("app.start_recording")} yes={t("common.start_recording")} no={resultShows ? t("app.open_result") : t("common.cancel")} onCancel={() => setStarting(null)}
          onNo={() => { setStarting(null); if (resultShows) go("result"); }} onYes={() => { setStarting(null); starting(); }}>
          {t("app.last_not_exported")}
        </ConfirmDialog>
      )}
      {leftOpen && !busy && (
        <ConfirmDialog kind="ask" title={t("app.open_party")} yes={t("app.open_again")} no={t("app.close_lobby_yes")} onYes={() => reopen(leftOpen)} onCancel={() => { setLeftOpen(null); notes.add(stillOpen(leftOpen, () => openLeft.current(leftOpen))); }}
          onNo={() => { setLeftOpen(null); void platform.host?.closeLeft?.().catch(() => {}); }}>
          {t("app.closed_while_open")}
        </ConfirmDialog>
      )}
      {leftGame && !leftOpen && !busy && !dubbing && (
        <ConfirmDialog kind="ask" title={t("app.open_game")} yes={t("app.open_again")} no={t("app.delete_takes")} onYes={() => void goOn(leftGame)} onCancel={() => setLeftGame(null)}
          onNo={() => { setLeftGame(null); void takes?.drop?.(leftGame.id).catch(() => {}); }}>
          {t("app.closed_before_export", { name: leftGame.name })}
        </ConfirmDialog>
      )}
      {update && platform.updates && !(wantsUpdate ? occupied : busy) && !making.length && !exported.running && !leftOpen && !leftGame && (
        <UpdateDialog offer={update} updates={platform.updates} lost={lost} onClose={updateLater} />
      )}
      {leavingTo && (
        <LeaveDialog project={unsavedProject} onStay={() => { byBack.current = null; setLeavingTo(null); }}
          onLeave={() => {
            const p = leavingTo; setLeavingTo(null);
            leaveTo(p);
          }}
          onSave={() => {
            const p = leavingTo; setLeavingTo(null);
            void saver.current?.().then((ok) => { if (ok) leaveRef.current(p); else byBack.current = null; });
          }} />
      )}
      {quitDialog}
      {downloads.told && <SavedDialog saved={downloads.told} onClose={() => downloads.setTold(null)} />}
    </Shell>
    </NotifyProvider>
  );
}

/** What the top bar, and Back's hover (DUB-28), call a view. */
function backName(p: Place, party: boolean): string {
  const names: Record<Place, string> = { play: t("nav.play"), projects: t("nav.projects"), videos: t("nav.library"), lobby: party ? t("nav.lobby") : t("nav.play"), server: t("nav.server"), settings: t("nav.settings"), record: party ? t("nav.progress") : t("nav.record"), dub: t("nav.record"), result: t("nav.result") };
  return names[p];
}

/** Every screen: the sidebar | the top bar with the bell over the screen. Without a sidebar the bar has the name. */
function Shell({ at, notes, title, window, onBack, backTo, onForward, forwardTo, sidebar, sidebarButton, children }:
  { /** The screen that is open. */ at: string; notes: Notes; title: string; window: Platform; onBack?: () => void; backTo?: string; onForward?: () => void; forwardTo?: string; sidebar: ReactNode; sidebarButton?: ReactNode; children: ReactNode }) {
  const mac = !!window.window?.system;
  const edge = !window.window || mac;
  const bar = (
    <TitleBar title={title} window={window.window} brand={!sidebar} arrows onBack={onBack} backTo={backTo} onForward={onForward} forwardTo={forwardTo} sidebarButton={sidebarButton}>
      <Bell notes={notes} edge={edge} />
    </TitleBar>
  );
  // What opened this screen is gone: the keyboard goes on from the screen, not from the top of the window (DUB-217).
  const content = useRef<HTMLDivElement>(null);
  const was = useRef(at);
  useLayoutEffect(() => {
    const on = document.activeElement;
    if (was.current !== at && (!on || on === document.body)) content.current?.focus({ preventScroll: true });
    was.current = at;
  }, [at]);
  const screen = <div ref={content} className="content" tabIndex={-1}>{children}</div>;
  // A Mac's bar goes over the sidebar too, with the system's buttons at its start (DUB-91).
  if (mac) return (
    <div className="app" data-system-buttons>
      {bar}
      <div className="below-bar">{sidebar}<div className="column">{screen}</div></div>
      <PopUps notes={notes} />
    </div>
  );
  return (
    <div className="app">
      {sidebar}
      <div className="column">{bar}{screen}</div>
      <PopUps notes={notes} />
    </div>
  );
}

/** Back no longer leads into a party's game once it ended and its screens are left (Jakub, 18 Dec 12:52): `seen`
 *  once, then neither `seen` nor `there`. */
/** The buttons of notifications about a game's screens go with the screens (DUB-216). */
function useNotesOfGone(notes: Notes, record: boolean, result: boolean) {
  useEffect(() => { if (!record) { notes.gone("record"); notes.gone("dub"); } }, [notes, record]);
  useEffect(() => { if (!result) notes.gone("result"); }, [notes, result]);
}

function useForgetOnceGone(seen: boolean, there: boolean, forget: () => void) {
  const was = useRef(false);
  useEffect(() => {
    if (seen) was.current = true;
    else if (was.current && !there) { was.current = false; forget(); }
  }, [seen, there, forget]);
}

/** Browser player: Join a party, then the lobby. */
/** Whether this page opens the app by itself, on the party of its link (DUB-201). */
const opensApp = (platform: Platform) => !!platform.app?.byItself && !!(platform.joinCode ? formatCode(platform.joinCode) : platform.localServer);

/** The browser asks whether the page may open the app, and that question takes the focus: `true` until it's back, or a
 *  moment later when nothing was asked (DUB-216). */
function useOpening(platform: Platform): boolean {
  const [opening, setOpening] = useState(() => opensApp(platform));
  useEffect(() => {
    if (!opening) return;
    const look = () => { if (document.hasFocus()) setOpening(false); };
    const timer = setTimeout(() => { look(); addEventListener("focus", look); }, OPENING_MS);
    return () => { clearTimeout(timer); removeEventListener("focus", look); };
  }, [opening]);
  return opening;
}
const OPENING_MS = 1000;

function BrowserApp({ platform }: { platform: Platform }) {
  const { player: port, names } = platform;
  const view = usePlayer(port);
  const closesAt = useClosesAt(view);
  const downloads = useDownloads(view, port);
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [screen, setScreen] = useState<"join" | "lobby" | "record" | "dub" | "result">("join");
  // The local server joined, for its lobby (DUB-159).
  const [server, setServer] = useState<string>();
  const [notes] = useState(createNotes);
  const notify = useCallback<Notify>(({ to: _, ...note }, seen) => notes.add(note, seen), [notes]);
  const at = useRef(screen);
  at.current = screen;
  useEffect(() => {
    let was: PlayerView | null = null;
    return port?.subscribe((v) => {
      if (was && isLive(was.status) !== isLive(v.status)) notes.partyOver();
      for (const n of playerNotes(was, v)) {
        const { to, label } = playerNoteOpens(n, v);
        const run = () => { if (to === "dub") setOpenLine(lostLine(n)); setScreen(to); };
        notes.add({ ...n, party: true, opens: to, action: isLive(v.status) ? { label, run } : undefined }, saidThere(n, at.current, v) || n.key === "game" || (at.current === to && !isUrgent(n)));
      }
      savedSince(was, v).forEach(notes.drop);
      was = v;
    });
  }, [port, notes]);
  // Coming back after a short drop stays where you were (DUB-38).
  useEffect(() => { if (view.status === "joined") setScreen((s) => (s === "join" ? "lobby" : s)); }, [view.status]);
  // Progress opens when the host starts recording (Jakub, 17 Dec 17:13: "nothing happens for the browser guy").
  const recording = inLobby(view) && isLive(view.status) && !!view.recording;
  const takes = usePartyTakes(port, view, recording, platform.takeShelf);
  useEffect(() => { if (recording) setScreen("record"); }, [recording]);
  // Result opens once the dubbed video starts coming (Jakub, 17 Dec 20:57).
  const resultComing = useGameOver(view);
  const gameEnd = useGameEnd(view);
  useOpensResult(resultComing, view.hostInLobby, () => setScreen("result"));
  useNotesOfGone(notes, recording, resultComing);
  // The party is over: the lobby says so, unless the dubbed video is all in to watch (DUB-115).
  useEffect(() => { if (view.status === "ended" && !resultComing) setScreen((s) => (s === "join" ? s : "lobby")); }, [view.status, resultComing]);
  // The host cancelled the game: back to the lobby (DUB-62).
  useEffect(() => { if (view.cancelled) setScreen((s) => (s === "join" ? s : "lobby")); }, [view.cancelled]);
  const live = isLive(view.status);
  const going = useRef<Going | null>(null);
  // Nothing leads back to the join form while in the party (DUB-129).
  const nav = useBackNav(screen, (s) => setScreen(s === "join" && live ? "lobby" : s),
    // Nor to a lobby or a game that is over (DUB-162).
    (s) => (s === "join" ? live : s === "lobby" ? !live : s === "result" ? !resultComing : !recording),
    // A phone's Back closes what is open over the screen first, and during a take it ends the take (DUB-213).
    () => { if (closeDrawer()) return true; const on = !!going.current?.on(); going.current?.stop(); return on; });
  // Reloading asks first then.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (going.current?.on()) e.preventDefault(); };
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, []);
  const inParty = live && screen !== "join";
  useEffect(() => { if (inParty) nav.forget(); }, [inParty, nav.forget]);
  useForgetOnceGone(recording, screen === "record" || screen === "dub", nav.forget);
  const joining = screen === "join" || !inLobby(view);
  // The code of the party that ended: Join another party doesn't offer it, nor the link's (DUB-129).
  const [over, setOver] = useState<string | null>(null);
  const offered = over === null ? view.code || (platform.joinCode ?? "") : view.code === over ? "" : view.code;
  const again = () => { setOver(view.code); platform.forgetJoinCode?.(); setScreen("join"); };
  const progressNow = !joining && screen === "record" && recording;
  const recordNow = !joining && screen === "dub" && recording && port && platform.mic;
  const phone = usePhone();
  // Nothing comes of the game: the host is back in the lobby, and so are the players. A phone stays on Result, which says so (DUB-220).
  const nothing = !phone && nothingComes(view);
  useEffect(() => { if (nothing) setScreen((s) => (s === "result" ? "lobby" : s)); }, [nothing]);
  // Before anything below opens it (Jakub, 27 Dec: "The microphone is in use all time instead of only when im recording").
  useLayoutEffect(() => platform.mic?.onlyInUse(phone), [platform.mic, phone]);
  // Record opens the microphone itself: only one of the two has it (DUB-123). On a phone the lobby is the first to ask for it (DUB-197).
  // Not while the browser asks whether the page may open the app: one question at a time.
  const opening = useOpening(platform);
  const mic = useMic(recordNow || opening || (phone && joining) ? undefined : platform.mic, platform.micChoice);
  const resultNow = !joining && screen === "result" && resultComing && port;
  const resume = useRef<Resume | null>(null);
  useEffect(() => { if (!resultNow) resume.current = null; }, [resultNow]);
  useTellLobby(port, joining ? null : !(progressNow || recordNow || resultNow));

  // Back to a screen this one was opened from is a step back, not one more on top.
  const backTo = (s: "lobby" | "record") => (nav.previous === s ? nav.back() : setScreen(s));
  // The app opens on the party of this page (DUB-201), once by itself.
  const onOpenApp = platform.app && ((code: string | null) => platform.app!.open(partyLink({ code, server: platform.localServer ?? platform.relayUrl ?? "" })));
  const askedApp = useRef(false);
  useEffect(() => {
    if (askedApp.current || !opensApp(platform)) return;
    askedApp.current = true;
    onOpenApp!(formatCode(platform.joinCode ?? ""));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const join = { onOpenApp, code: offered, name: view.name || (names?.load() ?? ""), view, local: platform.localServer, page: platform.page, last: platform.joinServer?.load(),
    onJoin: (code: string, name: string, server?: string) => { names?.save(name); setServer(server); if (server && server !== platform.localServer) platform.joinServer?.save(server); void port?.join(code, name, server); } };
  // A Local party's page is its own server's.
  const link = platform.page && (view.code || platform.localServer) ? { url: pageUrl(platform.page, view.code), clipboard: platform.clipboard } : undefined;
  const lobby = { view, closesAt, mic, link, clipboard: platform.clipboard, address: server && appUrl(server), downloads, onAgain: again, onUseThis: () => void port?.join(view.code, view.name, server), onRecord: () => setScreen("dub"), onLeave: () => { void port?.leave(); setScreen("join"); },
    cancelled: gameEnd.cancelled, onWantClips: port?.wantClips && (() => void port.wantClips!()),
    onRename: port?.rename ? (n: string) => { names?.save(n); void port.rename!(n); } : undefined };
  const own = port && { player: port, roles: view.roles, kept: view.kept, takes, code: view.code };
  // What is around a screen.
  const screenNow = joining ? "join" : progressNow ? "record" : recordNow ? "dub" : resultNow ? "result" : "lobby";
  const look = (small: boolean, screen: ReactNode) => small
    ? <PhoneNotesProvider value={{ notes, at: screenNow }}><div className="app phone">{screen}</div></PhoneNotesProvider>
    : <Shell at={screenNow} notes={notes} title={joining ? t("app.join_party") : progressNow ? t("nav.progress") : recordNow ? t("nav.record") : resultNow ? t("nav.result") : lobbyTitle(view.code, view.hostName)} window={platform} onBack={nav.canBack ? nav.back : undefined} onForward={nav.next ? nav.forward : undefined}
        sidebar={null /* nothing to change there (Jakub, 19 Dec 20:12) */}>{screen}</Shell>;
  const record = recordNow && <PartyRecord view={view} open={openLine} onOpened={() => setOpenLine(null)} phone={phone} look={look} going={going} {...own!} mic={platform.mic!} beep={platform.beep} deviceId={mic.device} deviceName={mic.name} onMic={mic.choose} onLastKept={gameEnd.onLastKept} link={link} onDone={() => backTo("record")} />;

  const shown = resultNow ? (phone ? <PhoneResult view={view} player={port} downloads={downloads} ended={gameEnd.ended} resume={resume} onLobby={() => backTo("lobby")} /> : <ResultScreen view={view} player={port} downloads={downloads} ended={gameEnd.ended} resume={resume} onLobby={() => setScreen("lobby")} />)
    : progressNow ? (phone ? <PhoneProgress view={view} own={own} onRecord={() => setScreen("dub")} onBack={() => backTo("lobby")} /> : <PlayerProgress view={view} own={own} onRecord={() => setScreen("dub")} />)
    : phone ? <PhoneLobby {...lobby} /> : <PlayerLobby {...lobby} />;
  return (
    <NotifyProvider value={notify}>
      {record || (joining && !resultNow ? <JoinScreen {...join} mic={mic} phone={phone} look={look} /> : look(phone, shown))}
      {downloads.told && <SavedDialog saved={downloads.told} onClose={() => downloads.setTold(null)} />}
    </NotifyProvider>
  );
}

export function App({ platform }: { platform: Platform }) {
  const { profile } = platform;
  // The one picked here. Without one: a player's page follows the browser, and the app stays in English until it's picked (DUB-181).
  useState(() => setLanguage(platform.language?.load() ?? (profile || !platform.language ? "en" : knownLanguage(platform.language.system()))));
  useLanguage();
  // The same one when the language changes: a new one loads everything again.
  const desktop = useMemo(() => profile && { ...platform, profile }, [platform]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only the app's own menus: the browser's (Reload, Inspect, …) never shows (Jakub, 16 Dec).
  useEffect(() => {
    // A phone's has Paste, and comes only where something is typed (DUB-216).
    const block = (e: Event) => { if (!(window.matchMedia?.("(pointer: coarse)")?.matches && isTyping(e.target))) e.preventDefault(); };
    addEventListener("contextmenu", block);
    return () => removeEventListener("contextmenu", block);
  }, []);
  return (
    <Catch window={platform.window}>
      {desktop ? <DesktopApp platform={desktop} /> : platform.player ? <BrowserApp platform={platform} /> : <StartScreen />}
    </Catch>
  );
}
