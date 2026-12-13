import { useEffect, useState, type ReactNode } from "react";
import "./tokens/tokens.css";
import "./components/app.css";
import type { LobbyView, Platform, PlayerView, Profile, ProfileDraft, RelayState, RelayWatch, Theme } from "./ports";
import { StartScreen } from "./features/start/StartScreen";
import { WelcomeScreen } from "./features/welcome/WelcomeScreen";
import { TitleBar } from "./components/TitleBar";
import { Sidebar, type Connection, type Place } from "./components/Sidebar";
import { ProjectsView, VideosView } from "./features/home/LibraryViews";
import { HostView } from "./features/home/HostView";
import { SettingsView } from "./features/settings/SettingsView";
import { LobbyScreen } from "./features/lobby/LobbyScreen";
import { JoinScreen } from "./features/join/JoinScreen";
import { PlayerLobby, inLobby, useMic, usePlayer } from "./features/player";

const SCHEME: Record<Theme, string> = { system: "light dark", light: "light", dark: "dark" };

const OFFLINE: Connection = { label: "Offline", dot: "var(--muted)" };

function hostConnection(v: LobbyView | null): Connection {
  switch (v?.status) {
    case "open": return { label: "Connected", dot: "var(--ok)" };
    case "connecting": return { label: "Connecting", dot: "var(--warn)" };
    case "reconnecting": return { label: "Reconnecting", dot: "var(--warn)" };
    default: return OFFLINE;
  }
}

function playerConnection(v: PlayerView): Connection {
  switch (v.status) {
    case "joined": return { label: "Connected", dot: "var(--ok)" };
    case "connecting": return { label: "Connecting", dot: "var(--warn)" };
    case "reconnecting": return { label: "Reconnecting", dot: "var(--warn)" };
    default: return OFFLINE;
  }
}

/** Outside a lobby, the sidebar shows whether the relay answers its pings. */
function useRelay(relay: RelayWatch | undefined, url: string | undefined): RelayState | null {
  const [state, setState] = useState<RelayState | null>(null);
  useEffect(() => (relay && url ? relay.watch(url, setState) : undefined), [relay, url]);
  return state;
}

function relayConnection(s: RelayState | null): Connection {
  switch (s) {
    case "online": return { label: "Connected", dot: "var(--ok)" };
    case "connecting": return { label: "Connecting", dot: "var(--warn)" };
    default: return OFFLINE;
  }
}

const inSession = (s: string | undefined) => s === "connecting" || s === "open" || s === "joined" || s === "reconnecting";

/** Desktop app: first launch, then Home, hosting and joining. */
function DesktopApp({ platform }: { platform: Platform & Required<Pick<Platform, "profile">> }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [place, setPlace] = useState<Place>("projects");
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  const player = usePlayer(platform.player);
  const playing = inLobby(player);
  const micOn = place === "join" || place === "settings" || (place === "lobby" && playing);
  const mic = useMic(micOn ? platform.mic : undefined, (r) => platform.player?.setMicReady(r), platform.micChoice);

  const relay = useRelay(platform.relay, profile?.relayUrl);
  useEffect(() => { platform.profile.load().then(setProfile); }, [platform]);
  useEffect(() => platform.host?.subscribe(setLobby), [platform]);
  useEffect(() => {
    if (profile) document.documentElement.style.colorScheme = SCHEME[profile.theme];
  }, [profile]);
  useEffect(() => {
    if (player.status === "joined") setPlace((p) => (p === "join" ? "lobby" : p));
  }, [player.status]);

  const save = async (d: ProfileDraft) => setProfile(await platform.profile.save(d));

  if (profile === undefined) return null;
  if (profile === null) return <WelcomeScreen onDone={save} window={platform.window} />;

  const host = () => {
    void platform.host?.start();
    setPlace("lobby");
  };
  const hosting = lobby && lobby.status !== "idle" ? lobby : null;
  const party = playing ? player.code : hosting?.code ?? null;

  let content;
  switch (place) {
    case "lobby":
      content = playing
        ? <PlayerLobby view={player} mic={mic} onAgain={() => setPlace("join")} />
        : hosting
          ? <LobbyScreen view={hosting} profile={profile} clipboard={platform.clipboard} onHost={host}
              onRemove={(peer) => void platform.host?.remove(peer)} />
          : <main className="main"><HostView hosting={false} onHost={host} onOpen={() => setPlace("lobby")} /></main>;
      break;
    case "host":
      content = <main className="main"><HostView hosting={!!hosting} onHost={host} onOpen={() => setPlace("lobby")} /></main>;
      break;
    case "videos": content = <main className="main"><VideosView /></main>; break;
    case "join":
      content = <JoinScreen code={player.status === "refused" ? player.code : ""} name={profile.name} view={player} mic={mic}
        onJoin={(code, name) => void platform.player?.join(code, name)} />;
      break;
    case "settings": content = <main className="main"><SettingsView profile={profile} save={save} mic={platform.mic ? mic : undefined} /></main>; break;
    default: content = <main className="main"><ProjectsView /></main>;
  }

  return (
    <Shell title={place === "lobby" && party ? `Lobby ${party}` : ""} window={platform} onHome={() => setPlace("projects")}
      sidebar={<Sidebar current={place} go={setPlace} party={party}
        connection={playing ? playerConnection(player) : inSession(lobby?.status) ? hostConnection(lobby) : relayConnection(relay)} />}>
      {content}
    </Shell>
  );
}

function Shell({ title, window, onHome, sidebar, children }:
  { title: string; window: Platform; onHome?: () => void; sidebar: ReactNode; children: ReactNode }) {
  return (
    <div className="app">
      <TitleBar title={title} window={window.window} onHome={onHome} />
      <div className="body">
        {sidebar}
        <div className="column">{children}</div>
      </div>
    </div>
  );
}

/** Browser player: Join a party, then the lobby. */
function BrowserApp({ platform }: { platform: Platform }) {
  const { player: port, names } = platform;
  const view = usePlayer(port);
  const relay = useRelay(platform.relay, platform.relayUrl);
  const mic = useMic(platform.mic, (r) => port?.setMicReady(r), platform.micChoice);
  const [screen, setScreen] = useState<"join" | "lobby">("join");
  useEffect(() => { if (view.status === "joined") setScreen("lobby"); }, [view.status]);
  const joining = screen === "join" || !inLobby(view);

  return (
    <Shell title={joining ? "Join a party" : `Lobby ${view.code}`} window={platform}
      sidebar={<Sidebar current={joining ? "join" : "lobby"} go={() => {}} party={joining ? null : view.code}
        connection={inSession(view.status) ? playerConnection(view) : relayConnection(relay)} library={false} />}>
      {joining
        ? <JoinScreen code={view.code || (platform.joinCode ?? "")} name={view.name || (names?.load() ?? "")} view={view} mic={mic}
            onJoin={(code, name) => { names?.save(name); void port?.join(code, name); }} />
        : <PlayerLobby view={view} mic={mic} onAgain={() => setScreen("join")} />}
    </Shell>
  );
}

export function App({ platform }: { platform: Platform }) {
  const { profile } = platform;
  if (profile) return <DesktopApp platform={{ ...platform, profile }} />;
  if (platform.player) return <BrowserApp platform={platform} />;
  return <StartScreen />;
}
