import { useEffect, useState } from "react";
import "./tokens/tokens.css";
import "./components/app.css";
import type { LobbyView, Platform, Profile, ProfileDraft, Theme } from "./ports";
import { StartScreen } from "./features/start/StartScreen";
import { WelcomeScreen } from "./features/welcome/WelcomeScreen";
import { TitleBar } from "./components/TitleBar";
import { Sidebar, type Connection, type Place } from "./components/Sidebar";
import { ProjectsView, VideosView, JoinView } from "./features/home/LibraryViews";
import { SettingsView } from "./features/settings/SettingsView";
import { LobbyScreen } from "./features/lobby/LobbyScreen";

const SCHEME: Record<Theme, string> = { system: "light dark", light: "light", dark: "dark" };

function connection(v: LobbyView | null): Connection {
  switch (v?.status) {
    case "open": return { label: "Connected", dot: "var(--ok)" };
    case "connecting": return { label: "Connecting", dot: "var(--warn)" };
    case "reconnecting": return { label: "Reconnecting", dot: "var(--warn)" };
    default: return { label: "Offline", dot: "var(--muted)" };
  }
}

/** Desktop app: first launch, then Home and the lobby. */
function DesktopApp({ platform }: { platform: Platform & Required<Pick<Platform, "profile">> }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [place, setPlace] = useState<Place>("projects");
  const [lobby, setLobby] = useState<LobbyView | null>(null);

  useEffect(() => { platform.profile.load().then(setProfile); }, [platform]);
  useEffect(() => platform.host?.subscribe(setLobby), [platform]);
  useEffect(() => {
    if (profile) document.documentElement.style.colorScheme = SCHEME[profile.theme];
  }, [profile]);

  const save = async (d: ProfileDraft) => setProfile(await platform.profile.save(d));

  if (profile === undefined) return null;
  if (profile === null) return <WelcomeScreen onDone={save} window={platform.window} />;

  const host = () => {
    void platform.host?.start();
    setPlace("lobby");
  };
  const inParty = lobby && lobby.status !== "idle" ? lobby : null;

  let content;
  switch (place) {
    case "lobby":
      content = inParty
        ? <LobbyScreen view={inParty} profile={profile} clipboard={platform.clipboard} onHost={host} />
        : <main className="main"><ProjectsView onHost={host} /></main>;
      break;
    case "videos": content = <main className="main"><VideosView /></main>; break;
    case "join": content = <main className="main"><JoinView /></main>; break;
    case "settings": content = <main className="main"><SettingsView profile={profile} save={save} /></main>; break;
    default: content = <main className="main"><ProjectsView onHost={host} /></main>;
  }

  return (
    <div className="app">
      <TitleBar window={platform.window} onHome={() => setPlace("projects")} />
      <div className="body">
        <Sidebar current={place} go={setPlace} party={inParty?.code ?? null} connection={connection(lobby)} />
        <div className="column">{content}</div>
      </div>
    </div>
  );
}

export function App({ platform }: { platform: Platform }) {
  const { profile } = platform;
  if (!profile) return <StartScreen />;
  return <DesktopApp platform={{ ...platform, profile }} />;
}
