// Browser platform: web APIs only (also used by the desktop WebView for the mic).
import { browserRelayWatch } from "./relay";
import type { ClipboardPort, MicChoice, MicClip, MicPort, MicState, NameStore, Platform, PlayerPort, Recording, HostingChoice, JoinServerStore } from "../../ports";
import { wav } from "../../wav";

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
  /** Hear yourself, on its way to the speakers. */
  let ear: GainNode | null = null;
  let recorder: MediaRecorder | null = null;
  let monitoring = false;
  let pending: ((r: { seconds: number; blob: Blob }) => void) | null = null;
  // Browsers start audio suspended until the page is used; resume on the first click or key.
  const wake = () => { void audio?.resume(); };

  // The mic asked for with open, until close: let go while the app isn't focused, on again when it is (DUB-92).
  let wanted: { deviceId: string | null; onLevel: (level: number, peak: number) => void; onBack?: (s: MicState) => void } | null = null;
  // Let go because the app isn't focused.
  let resting = false;
  // A take is on its way or a recording waits for the mic: it stays on without focus.
  let held = false;
  let queued = false;
  let turning: Promise<MicState> = Promise.resolve("missing");
  let waiters: (() => void)[] = [];
  const away = () => document.hidden || !document.hasFocus();
  const busy = () => held || queued || recorder?.state === "recording";
  const wakeWaiters = () => { const all = waiters; waiters = []; for (const w of all) w(); };

  /** Lets the mic go when the app is left, and turns it on again on return. */
  function look() {
    wakeWaiters();
    if (!wanted) return;
    if (away()) {
      if (!stream || busy()) return;
      release();
      resting = true;
      wanted.onLevel(0, 0);
    } else if (resting) {
      resting = false;
      const w = wanted;
      turning = turnOn(w.deviceId, w.onLevel);
      void turning.then((s) => { if (wanted === w) w.onBack?.(s); });
    }
  }

  function watch(on: boolean) {
    const set = on ? "addEventListener" : "removeEventListener";
    window[set]("focus", look);
    window[set]("blur", look);
    document[set]("visibilitychange", look);
  }

  // Counts opens and closes: a mic that was allowed only after a newer one was asked for is turned off at once.
  let round = 0;

  /** Turns the open mic off, leaving Hear yourself as it is for the next one. */
  function release() {
    round++;
    cancelAnimationFrame(frame);
    removeEventListener("pointerdown", wake);
    removeEventListener("keydown", wake);
    if (recorder?.state === "recording") recorder.stop();
    recorder = null;
    source = null;
    ear = null;
    stream?.getTracks().forEach((t) => t.stop());
    void audio?.close();
    stream = null;
    audio = null;
    queued = false;
    wakeWaiters();
  }

  async function turnOn(deviceId: string | null, onLevel: (level: number, peak: number) => void): Promise<MicState> {
    const mine = round;
    if (!navigator.mediaDevices?.getUserMedia) return "missing";
    while (!stream) {
      while (away() && !busy() && mine === round) await new Promise<void>((done) => waiters.push(done));
      if (mine !== round) return "allowed";
      try {
        const audioOpts: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        if (deviceId) audioOpts.deviceId = { exact: deviceId };
        const got = await navigator.mediaDevices.getUserMedia({ audio: audioOpts });
        if (mine !== round) { got.getTracks().forEach((t) => t.stop()); return "allowed"; }
        // Left while it was turning on (the browser's question takes the focus too): off again until the return.
        if (away() && !busy()) got.getTracks().forEach((t) => t.stop());
        else stream = got;
      } catch (e) {
        if (mine === round) queued = false;
        const name = (e as DOMException).name;
        return name === "NotFoundError" || name === "OverconstrainedError" ? "missing" : "blocked";
      }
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
    if (monitoring) listen();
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
    if (queued) { queued = false; begin(); }
    return "allowed";
  }

  /** Hear yourself as one channel, so a mic that comes in on one side is heard on both speakers (DUB-108). */
  function listen() {
    if (!source || !audio || ear) return;
    ear = audio.createGain();
    ear.channelCount = 1;
    ear.channelCountMode = "explicit";
    ear.channelInterpretation = "speakers";
    ear.connect(audio.destination);
    source.connect(ear);
  }

  /** A recording's sound, mixed into one channel. The web view records in its own format (WebM, MP4): it is decoded
   *  to plain samples. */
  async function read(blob: Blob): Promise<Recording> {
    const ctx = audio ?? new AudioContext();
    const bytes = await blob.arrayBuffer();
    if (!bytes.byteLength) return { rate: ctx.sampleRate, samples: new Float32Array(0) };
    const buf = await ctx.decodeAudioData(bytes);
    const samples = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < ch.length; i++) samples[i] += ch[i] / buf.numberOfChannels;
    }
    return { rate: buf.sampleRate, samples };
  }

  function begin() {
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
  }

  /** The recording is done with: without focus, the mic goes now. */
  function ended() {
    held = queued = false;
    look();
  }

  return {
    open(deviceId, onLevel, onBack) {
      release();
      if (!wanted) watch(true);
      wanted = { deviceId, onLevel, onBack };
      resting = false;
      return (turning = turnOn(deviceId, onLevel));
    },
    hold(on) {
      held = on;
      look();
      return stream ? null : turning;
    },
    async devices() {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")
        .map((d) => ({ id: d.deviceId, label: d.label }));
    },
    close() {
      if (wanted) watch(false);
      wanted = null;
      resting = held = monitoring = false;
      release();
    },
    startRecording() {
      // Just back: it starts once the mic is on.
      if (!stream) queued = !!wanted;
      else begin();
    },
    stopTake() {
      // Held until the sound is read: letting the mic go closes the audio that reads it.
      held = true;
      return new Promise<Recording>((done, fail) => {
        pending = ({ blob }) => {
          pending = null;
          read(blob).then(done, fail);
        };
        if (recorder?.state === "recording") recorder.stop();
        else pending({ seconds: 0, blob: new Blob() });
      }).finally(ended);
    },
    stopRecording() {
      // Held until the sound is read, as for a take.
      held = true;
      return new Promise<MicClip>((done) => {
        pending = async ({ seconds, blob }) => {
          pending = null;
          // One channel plays on both speakers, also when the mic came in on one side only (DUB-108).
          const sound = await read(blob).then(wav).catch(() => blob);
          const el = new Audio(URL.createObjectURL(sound));
          done({
            seconds,
            // Paused before it began: not a failure.
            play: (onEnd) => {
              el.onended = onEnd;
              return el.play().catch((e: DOMException) => { if (e.name !== "AbortError") throw e; });
            },
            pause: () => el.pause(),
            position: () => seconds ? Math.min(1, el.currentTime / seconds) : 0,
          });
        };
        if (recorder?.state === "recording") recorder.stop();
        else pending({ seconds: 0, blob: new Blob() });
      }).finally(ended);
    },
    monitor(on) {
      monitoring = on;
      if (!source || !audio) return;
      void audio.resume();
      if (on) return listen();
      if (!ear) return;
      source.disconnect(ear);
      ear.disconnect();
      ear = null;
    },
  };
}

/** The last name, in this browser's local storage. */
function browserNames(key = "letsdubit.name"): NameStore {
  return {
    load: () => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } },
    save: (name) => { try { localStorage.setItem(key, name); } catch { /* private mode: forget it */ } },
  };
}

/** The microphone picked last time, in local storage. */
export function browserMicChoice(key = "letsdubit.mic"): MicChoice {
  return {
    load: () => { try { return localStorage.getItem(key); } catch { return null; } },
    save: (id) => { try { if (id === null) localStorage.removeItem(key); else localStorage.setItem(key, id); } catch { /* private mode: forget it */ } },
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
