// What the UI needs from the platform. Features use only these types;
// adapters/ implement them (Tauri on desktop, browser APIs on the web).

export type Theme = "system" | "light" | "dark";
export type Device = "desktop" | "browser";

export interface Profile {
  name: string;
  relayUrl: string;
  theme: Theme;
  /** Made on first launch, e.g. "dp-7f3a-91c2-e04b". */
  installId: string;
}

export interface ProfileDraft {
  name: string;
  relayUrl: string;
  theme: Theme;
}

export interface ProfilePort {
  /** null on first launch. */
  load(): Promise<Profile | null>;
  /** Checks and saves; rejects with a message if the fields are wrong. */
  save(draft: ProfileDraft): Promise<Profile>;
}

export type LobbyStatus = "idle" | "connecting" | "open" | "reconnecting" | "unreachable" | "closed";

export interface Player {
  peer: number;
  name: string;
  device: Device;
  connected: boolean;
}

export interface LobbyView {
  status: LobbyStatus;
  /** As players see it: "KXR-428". */
  code: string | null;
  joinLink: string | null;
  players: Player[];
}

/** The host's lobby (desktop only). */
export interface HostPort {
  /** Host a party; also Try again and Host a new party. */
  start(): Promise<void>;
  /** Calls back now and on every change; returns an unsubscribe function. */
  subscribe(listener: (view: LobbyView) => void): () => void;
}

/** The frameless desktop window's controls. */
export interface WindowPort {
  minimise(): void;
  toggleMaximise(): void;
  close(): void;
}

export interface ClipboardPort {
  write(text: string): Promise<void>;
}

export interface Platform {
  device: Device;
  clipboard: ClipboardPort;
  profile?: ProfilePort;
  host?: HostPort;
  window?: WindowPort;
}
