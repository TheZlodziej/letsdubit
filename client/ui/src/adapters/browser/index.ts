// Browser platform: web APIs only (also used by the desktop WebView for the mic).
import { browserRelayWatch } from "./relay";
import type { ClipboardPort, MicChoice, MicClip, MicPort, NameStore, Platform, PlayerPort, Recording, HostingChoice, JoinServerStore } from "../../ports";

export const browserClipboard: ClipboardPort = {
  write: (text) => navigator.clipboard.writeText(text),
  read: () => navigator.clipboard.readText(),
};

/** getUserMedia for the mic, Web Audio for its level. */
export function browserMic(): MicPort {
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let frame = 0;
  let source: MediaStreamAudioSourceNode | null = null;
  let recorder: MediaRecorder | null = null;
  let monitoring = false;
  let pending: ((r: { seconds: number; blob: Blob }) => void) | null = null;
  // Browsers start audio suspended until the page is used; resume on the first click or key.
  const wake = () => { void audio?.resume(); };

  function close() {
    cancelAnimationFrame(frame);
    removeEventListener("pointerdown", wake);
    removeEventListener("keydown", wake);
    if (recorder?.state === "recording") recorder.stop();
    recorder = null;
    source = null;
    monitoring = false;
    stream?.getTracks().forEach((t) => t.stop());
    void audio?.close();
    stream = null;
    audio = null;
  }

  return {
    async open(deviceId, onLevel) {
      close();
      if (!navigator.mediaDevices?.getUserMedia) return "missing";
      try {
        const audioOpts: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        if (deviceId) audioOpts.deviceId = { exact: deviceId };
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioOpts });
      } catch (e) {
        const name = (e as DOMException).name;
        return name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "blocked";
      }
      audio = new AudioContext();
      if (audio.state === "suspended") {
        void audio.resume();
        addEventListener("pointerdown", wake);
        addEventListener("keydown", wake);
      }
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      source = audio.createMediaStreamSource(stream);
      source.connect(analyser);
      if (monitoring) source.connect(audio.destination);
      const samples = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        let peak = 0;
        for (const s of samples) { sum += s * s; peak = Math.max(peak, Math.abs(s)); }
        // RMS of speech is about 0.05 to 0.2: scale so talking fills most of the meter.
        onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 5), Math.min(1, peak));
        frame = requestAnimationFrame(tick);
      };
      tick();
      return "allowed";
    },
    async devices() {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")
        .map((d) => ({ id: d.deviceId, label: d.label }));
    },
    close,
    startRecording() {
      if (!stream) return;
      void audio?.resume();
      recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      const started = performance.now();
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        pending?.({ seconds: (performance.now() - started) / 1000, blob: new Blob(parts, { type: recorder?.mimeType || "audio/webm" }) });
      };
      recorder.start();
    },
    stopTake() {
      return new Promise<Recording>((done, fail) => {
        pending = ({ blob }) => {
          pending = null;
          // The web view records in its own format (WebM, MP4): decode it to plain samples.
          const ctx = audio ?? new AudioContext();
          blob.arrayBuffer()
            .then((bytes) => bytes.byteLength ? ctx.decodeAudioData(bytes) : null)
            .then((buf) => {
              if (!buf) return done({ rate: ctx.sampleRate, samples: new Float32Array(0) });
              const samples = new Float32Array(buf.length);
              for (let c = 0; c < buf.numberOfChannels; c++) {
                const ch = buf.getChannelData(c);
                for (let i = 0; i < ch.length; i++) samples[i] += ch[i] / buf.numberOfChannels;
              }
              done({ rate: buf.sampleRate, samples });
            }, fail);
        };
        if (recorder?.state === "recording") recorder.stop();
        else pending({ seconds: 0, blob: new Blob() });
      });
    },
    stopRecording() {
      return new Promise<MicClip>((done) => {
        pending = ({ seconds, blob }) => {
          pending = null;
          const url = URL.createObjectURL(blob);
          done({
            seconds,
            play(onEnd) {
              const el = new Audio(url);
              el.onended = onEnd;
              void el.play();
              return () => { el.pause(); el.onended = null; };
            },
          });
        };
        if (recorder?.state === "recording") recorder.stop();
        else pending({ seconds: 0, blob: new Blob() });
      });
    },
    monitor(on) {
      monitoring = on;
      if (!source || !audio) return;
      void audio.resume();
      if (on) source.connect(audio.destination);
      else try { source.disconnect(audio.destination); } catch { /* was not connected */ }
    },
  };
}

/** The last name, in this browser's local storage. */
export function browserNames(key = "letsdubit.name"): NameStore {
  return {
    load: () => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } },
    save: (name) => { try { localStorage.setItem(key, name); } catch { /* private mode: forget it */ } },
  };
}

/** The microphone picked last time, in local storage. */
export function browserMicChoice(key = "letsdubit.mic"): MicChoice {
  return {
    load: () => { try { return localStorage.getItem(key); } catch { return null; } },
    save: (id) => { try { localStorage.setItem(key, id); } catch { /* private mode: forget it */ } },
  };
}

/** The party server last joined through, remembered in this webview (DUB-24). */
export function browserJoinServer(key = "letsdubit.joinServer"): JoinServerStore {
  return {
    load: () => { try { return localStorage.getItem(key); } catch { return null; } },
    save: (v) => { try { localStorage.setItem(key, v); } catch { /* private mode: forget it */ } },
  };
}

/** Where to host, remembered in this webview (DUB-22). */
export function browserHostingChoice(key = "letsdubit.hosting"): HostingChoice {
  return {
    load: () => {
      try { const v = localStorage.getItem(key); return v === "alone" || v === "local" || v === "online" ? v : null; } catch { return null; }
    },
    save: (h) => { try { localStorage.setItem(key, h); } catch { /* private mode: forget it */ } },
  };
}

/** The code in a join link: /j/KXR-428. */
export function joinCodeFrom(path: string): string | undefined {
  const m = /^\/j\/([^/]+)\/?$/.exec(path);
  const code = m ? decodeURIComponent(m[1]) : undefined;
  return code === LOCAL ? undefined : code;
}

/** /j/local: the party on the server that served this page (DUB-37). */
const LOCAL = "local";

/** The party server this page was opened for: /j/local is its own server; else ?server=… (DUB-31). */
export function pageServer(loc: { pathname: string; search: string; protocol: string; host: string } = location): string | undefined {
  if (/^\/j\/local\/?$/.test(loc.pathname)) return serverFrom("?server=local", loc);
  return serverFrom(loc.search, loc);
}

export function browserPlatform(player?: PlayerPort, relayUrl?: string): Platform {
  return {
    device: "browser",
    clipboard: browserClipboard,
    player,
    mic: browserMic(),
    names: browserNames(),
    micChoice: browserMicChoice(),
    joinCode: joinCodeFrom(location.pathname) ?? codeFrom(location.search),
    localServer: pageServer(),
    page: location,
    joinServer: browserJoinServer(),
    relay: browserRelayWatch(),
    relayUrl,
  };
}

const OLD_PREFIX = "dubparty.";

/** DUB-23: settings this browser kept under the app's old name move to the new
 *  one; a value already under the new name wins. Composition roots call it at start. */
export function carryOverKeys(): void {
  try {
    const old = Object.keys(localStorage).filter((k) => k.startsWith(OLD_PREFIX));
    for (const key of old) {
      const now = "letsdubit." + key.slice(OLD_PREFIX.length);
      const value = localStorage.getItem(key);
      if (localStorage.getItem(now) === null && value !== null) localStorage.setItem(now, value);
      localStorage.removeItem(key);
    }
  } catch { /* private mode: nothing kept anyway */ }
}

/** The party server named in a link: ?server=ws://192.168.1.20:6767 (DUB-31). Only ws:// and wss://.
 *  ?server=local is the server that served this page, over wss:// on https (Jakub, 17 Dec 20:47). */
export function serverFrom(search: string, page: { protocol: string; host: string } = location): string | undefined {
  const s = new URLSearchParams(search).get("server")?.trim();
  if (s === "local") return `${page.protocol === "https:" ? "wss" : "ws"}://${page.host}`;
  return s && /^wss?:\/\/./.test(s) ? s : undefined;
}

/** The code in a link's query: ?code=KXR-428 (DUB-31). */
export function codeFrom(search: string): string | undefined {
  const code = new URLSearchParams(search).get("code")?.trim();
  return code && code !== "null" ? code : undefined;
}
