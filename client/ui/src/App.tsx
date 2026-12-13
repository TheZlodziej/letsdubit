import { useEffect, useState, type ReactNode } from "react";
import "./tokens/tokens.css";
import "./components/app.css";
import type { LobbyView, Platform, PlayerView, Profile, ProfileDraft, Theme } from "./ports";
import { StartScreen } from "./features/start/StartScreen";
import { WelcomeScreen } from "./features/welcome/WelcomeScreen";
import { TitleBar } from "./components/TitleBar";
import { Sidebar, type Connection, type Place } from "./components/Sidebar";
import { ProjectsView, VideosView, JoinView } from "./features/home/LibraryViews";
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

/** Desktop app: first launch, then Home, hosting and joining. */
function DesktopApp({ platform }: { platform: Platform & Required<Pick<Platform, "profile">> }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [place, setPlace] = useState<Place>("projects");
  const [lobby, setLobby] = useState<LobbyView | null>(null);
  /** Set while P1 is open: the code from Join a party. */
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const player = usePlayer(platform.player);
  const playing = inLobby(player);
  const mic = useMic(joinCode !== null || playing ? platform.mic : undefined, (r) => platform.player?.setMicReady(r));

  useEffect(() => { platform.profile.load().then(setProfile); }, [platform]);
  useEffect(() => platform.host?.subscribe(setLobby), [platform]);
  useEffect(() => {
    if (profile) document.documentElement.style.colorScheme = SCHEME[profile.theme];
  }, [profile]);
  useEffect(() => {
    if (player.status === "joined" && joinCode !== null) {
      setJoinCode(null);
      setPlace("lobby");
    }
  }, [player.status, joinCode]);

  const save = async (d: ProfileDraft) => setProfile(await platform.profile.save(d));

  if (profile === undefined) return null;
  if (profile === null) return <WelcomeScreen onDone={save} window={platform.window} />;

  if (joinCode !== null) {
    return (
      <JoinScreen code={joinCode} name={profile.name} view={player} mic={mic} window={platform.window}
        onJoin={(code, name) => void platform.player?.join(code, name)}
        onHome={() => { if (player.status !== "connecting") setJoinCode(null); }} />
    );
  }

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
        ? <PlayerLobby view={player} mic={mic} onAgain={() => setJoinCode("")} />
        : hosting
          ? <LobbyScreen view={hosting} profile={profile} clipboard={platform.clipboard} onHost={host} />
          : <main className="main"><ProjectsView onHost={host} /></main>;
      break;
    case "videos": content = <main className="main"><VideosView /></main>; break;
    case "join": content = <main className="main"><JoinView onJoin={setJoinCode} /></main>; break;
    case "settings": content = <main className="main"><SettingsView profile={profile} save={save} /></main>; break;
    default: content = <main className="main"><ProjectsView onHost={host} /></main>;
  }

  return (
    <Shell title={place === "lobby" && party ? `Lobby ${party}` : ""} window={platform} onHome={() => setPlace("projects")}
      sidebar={<Sidebar current={place} go={setPlace} party={party}
        connection={playing ? playerConnection(player) : hostConnection(lobby)} />}>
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

/** Browser player: P1 Join, then P2 Lobby. */
function BrowserApp({ platform }: { platform: Platform }) {
  const { player: port, names } = platform;
  const view = usePlayer(port);
  const mic = useMic(platform.mic, (r) => port?.setMicReady(r));
  const [screen, setScreen] = useState<"join" | "lobby">("join");
  useEffect(() => { if (view.status === "joined") setScreen("lobby"); }, [view.status]);

  if (screen === "join" || !inLobby(view)) {
    return (
      <JoinScreen code={view.code || (platform.joinCode ?? "")} name={view.name || (names?.load() ?? "")} view={view} mic={mic}
        onJoin={(code, name) => { names?.save(name); void port?.join(code, name); }} />
    );
  }
  return (
    <Shell title={`Lobby ${view.code}`} window={platform}
      sidebar={<Sidebar current="lobby" go={() => {}} party={view.code} connection={playerConnection(view)} library={false} />}>
      <PlayerLobby view={view} mic={mic} onAgain={() => setScreen("join")} />
    </Shell>
  );
}

export function App({ platform }: { platform: Platform }) {
  const { profile } = platform;
  if (profile) return <DesktopApp platform={{ ...platform, profile }} />;
  if (platform.player) return <BrowserApp platform={platform} />;
  return <StartScreen />;
}
