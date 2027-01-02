// Browser player: the Rust PlayerSession compiled to WebAssembly (client/wasm)
// decides; this adapter owns the WebSocket and the timers and carries out
// the effects it returns. The composition root passes in the wasm class, so
// this file does not depend on the generated package.
import type { ClipFile, PlayerPort, PlayerView, ResultFiles } from "../../ports";
import { keepAlive } from "../keepAlive";

/** The wasm `PlayerClient`: every call returns effects as JSON. */
interface PlayerCore {
  join(): string;
  connected(): string;
  frame(bytes: Uint8Array): string;
  connectionLost(): string;
  retryDue(): string;
  leave(): string;
  rename(name: string): string;
  setInLobby(here: boolean): string;
  setAtRecord(on: boolean): string;
  setTaking(on: boolean): string;
  wantClips(): string;
  view(): string;
  /** The clips the host sent, as JSON; clipBytes(i) is the i-th one's video (DUB-31). */
  clips(): string;
  clipBytes(i: number): Uint8Array;
  sendTake(line: string, startMs: bigint, samples: Float32Array, rate: number, tries: number, normalize: boolean): string;
  /** The dubbed video the host sent, empty until it is all in, and its subtitles ("srt" or "vtt") (DUB-31). */
  resultVideo(): Uint8Array;
  resultZip(): Uint8Array;
  resultText(kind: "srt" | "vtt" | "name"): string;
  /** The party's project file, empty until it is all in, and asking the host for it (DUB-55). */
  projectFile(): Uint8Array;
  wantProject(): string;
  free(): void;
}

/** `key`: a secret for this party; `last`: the one this tab had before, "" without one (DUB-216). */
export type MakeCore = (relayUrl: string, code: string, name: string, key: string, last: string) => PlayerCore;

const KEY = "letsdubit.key";

/** A new secret, and the tab's last one: after a reload the relay gives the player's place back to whoever has it. */
function keys(): [key: string, last: string] {
  // Not randomUUID: a page over plain http has none.
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const last = sessionStorage.getItem(KEY) ?? "";
    sessionStorage.setItem(KEY, key);
    return [key, last];
  } catch {
    return [key, ""];
  }
}

type Effect = { connect: string } | { send: number[] } | { retryAfterMs: number } | { disconnect: true };

const CONNECT_MS = 10_000;

const IDLE: PlayerView = {
  status: "idle", error: null, ended: null, code: "", name: "", me: null, hostAway: false, hostName: null, people: [],
};

export function wasmPlayer(make: MakeCore, relayUrl: string): PlayerPort {
  let core: PlayerCore | null = null;
  let ws: WebSocket | null = null;
  let view = IDLE;
  let clipUrls: string[] = [];
  let resultUrls: string[] = [];
  const listeners = new Set<(v: PlayerView) => void>();
  type Timer = ReturnType<typeof setTimeout> | undefined;
  const timers: Record<"retry" | "connect", Timer> = { retry: undefined, connect: undefined };
  const alive = keepAlive(() => ws?.send("ping"), lost);

  const clear = (k: keyof typeof timers) => { clearTimeout(timers[k]); timers[k] = undefined; };

  function hangUp() {
    const old = ws;
    ws = null;
    alive.stop(); clear("connect");
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      old.close();
    }
  }

  function lost() {
    hangUp();
    if (core) apply(core.connectionLost());
  }

  function connect(url: string) {
    hangUp();
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      return void queueMicrotask(lost);
    }
    ws = socket;
    socket.binaryType = "arraybuffer";
    timers.connect = setTimeout(lost, CONNECT_MS);
    socket.onopen = () => {
      clear("connect");
      alive.heard();
      if (core) apply(core.connected());
    };
    socket.onmessage = (e) => {
      alive.heard();
      if (e.data instanceof ArrayBuffer && core) apply(core.frame(new Uint8Array(e.data)));
    };
    socket.onclose = socket.onerror = () => { if (ws === socket) lost(); };
  }

  function apply(json: string) {
    for (const fx of JSON.parse(json) as Effect[]) {
      if ("connect" in fx) connect(fx.connect);
      else if ("send" in fx) ws?.send(new Uint8Array(fx.send));
      else if ("retryAfterMs" in fx) {
        clear("retry");
        timers.retry = setTimeout(() => core && apply(core.retryDue()), fx.retryAfterMs);
      } else hangUp();
    }
    if (core) view = JSON.parse(core.view()) as PlayerView;
    for (const cb of listeners) cb(view);
  }

  return {
    async join(code, name, server) {
      if (view.status === "connecting" || view.status === "joined" || view.status === "reconnecting") return;
      clear("retry");
      hangUp();
      core?.free();
      for (const u of [...clipUrls, ...resultUrls]) URL.revokeObjectURL(u);
      clipUrls = [];
      resultUrls = [];
      core = make(server || relayUrl, code, name, ...keys());
      apply(core.join());
    },
    async leave() {
      clear("retry");
      if (core) apply(core.leave());
    },
    async rename(name) {
      if (core) apply(core.rename(name));
    },
    setInLobby(here) {
      if (core) apply(core.setInLobby(here));
    },
    setAtRecord(on) {
      if (core) apply(core.setAtRecord(on));
    },
    setTaking(on) {
      if (core) apply(core.setTaking(on));
    },
    async wantClips() {
      if (core) apply(core.wantClips());
    },
    async clips(): Promise<ClipFile[]> {
      if (!core) return [];
      for (const u of clipUrls) URL.revokeObjectURL(u);
      const list = JSON.parse(core.clips()) as Omit<ClipFile, "url">[];
      clipUrls = list.map((_, i) => URL.createObjectURL(new Blob([core!.clipBytes(i) as BlobPart], { type: "video/mp4" })));
      return list.map((c, i) => ({ ...c, url: clipUrls[i] }));
    },
    async result(): Promise<ResultFiles | null> {
      const zip = core?.resultZip();
      if (!core || !zip?.length) return null;
      for (const u of resultUrls) URL.revokeObjectURL(u);
      const video = core.resultVideo();
      resultUrls = [URL.createObjectURL(new Blob([core.resultText("vtt")], { type: "text/vtt" }))];
      if (video.length) resultUrls.push(URL.createObjectURL(new Blob([video as BlobPart], { type: "video/mp4" })));
      return { video: resultUrls[1] ?? null, subtitles: resultUrls[0], zip: { name: core.resultText("name"), size: zip.length } };
    },
    // A browser never says whether its download was refused, cancelled or failed, so Download stays on (DUB-120).
    // It downloads the host's whole export, zipped; it lands in the browser's downloads folder (Jakub, 17 Dec 22:14).
    async saveResult() {
      if (!core) throw new Error("@not_in_party");
      const name = core.resultText("name");
      const zip = core.resultZip();
      if (!zip.length) throw new Error("@nothing_to_save");
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return { path: name, name };
    },
    async wantProject() {
      if (core) apply(core.wantProject());
    },
    // A browser downloads the project file (DUB-55), as it does the zip.
    async saveProject() {
      const name = view.projectFile?.name;
      const file = core?.projectFile();
      if (!core || !name || !file?.length) throw new Error("@nothing_to_save");
      const url = URL.createObjectURL(new Blob([file as BlobPart], { type: "application/zip" }));
      Object.assign(document.createElement("a"), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return { path: name, name };
    },
    async sendTake(line, startMs, rec, tries = 1, normalize = true) {
      if (core) apply(core.sendTake(line, BigInt(Math.max(0, Math.round(startMs))), rec.samples, rec.rate, tries, normalize));
    },
    subscribe(cb) {
      listeners.add(cb);
      cb(view);
      return () => listeners.delete(cb);
    },
  };
}
