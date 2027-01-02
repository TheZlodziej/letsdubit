// Browser platform: web APIs only (also used by the desktop WebView for the mic).
import { browserRelayWatch } from "./relay";
import { browserTakeShelf } from "./takeShelf";
export { refuseFiles } from "./refuseFiles";
import { webAudioBeep } from "../webaudio/beep";
import { webAudioTape, type Record, type Recorder } from "../webaudio/tape";
import type { AppOpener, Browser, ClipboardPort, LanguageChoice, MicChoice, MicClip, MicPort, MicState, NameStore, Platform, PlayerPort, Recording, HostingChoice, JoinServerStore } from "../../ports";
import { wav } from "../../wav";
import { isSilent } from "../../silent";
import { codeIn, isLocalLink } from "../../features/join/code";

export const browserClipboard: ClipboardPort = {
  write: (text) => navigator.clipboard.writeText(text),
  read: () => navigator.clipboard.readText(),
};

/** Which browser this is. The others on an iPhone, and Chrome everywhere, say Safari too. */
export function browserOf(agent: string): Browser {
  if (/Firefox\//.test(agent)) return "firefox";
  return /Version\/.*Safari\//.test(agent) && !/Chrom|CriOS|FxiOS|Edg|Android/.test(agent) ? "safari" : "other";
}

/** A page inside another app, such as Messenger: many of them give it no microphone, and have no place to allow it. */
export const isInsideApp = (agent: string): boolean =>
  /FBAN|FBAV|FB_IAB|Instagram|Snapchat|musical_ly|BytedanceWebview|MicroMessenger|\bLine\/|; wv\)/.test(agent) || (/iPhone|iPad|iPod/.test(agent) && !/Safari\//.test(agent));

/** The web view on Linux. What its open microphone gives comes later and later, so each take opens it anew (DUB-213). */
export const isWebKitGtk = (agent: string): boolean => /Linux/.test(agent) && browserOf(agent) === "safari";

/** Safari's engine on a Mac or an iPhone, where every browser has it. Its microphone can be on and give nothing, until it's
 *  asked for again (https://bugs.webkit.org/show_bug.cgi?id=180748). */
const isAppleWebKit = (agent: string): boolean => /Macintosh|iPhone|iPad|iPod/.test(agent) && /AppleWebKit/.test(agent) && !/Chrom/.test(agent);
/** A microphone that works gives some sound sooner than this, also in a quiet room. */
const DEAD_MS = 1_500;
const LOOK_MS = 50;

/** What wakes audio that stands still: a touch counts in Safari only once it's a click. */
const WAKES = ["pointerdown", "click", "keydown"] as const;

/** A take goes on this long after Stop: the last of what was said is still on its way from the microphone (DUB-213). */
const TAIL_MS = 150;

/** Records with the browser's own recorder, where Web Audio can't. */
const mediaRecorder = (stream: MediaStream): Record => (done) => {
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.onstop = () => done(new Blob(parts, { type: recorder.mimeType || "audio/webm" }));
  recorder.start();
  let on = true;
  const end = () => { if (recorder.state === "recording") recorder.stop(); };
  return { recording: () => on && recorder.state === "recording", stop: (tailMs) => { on = false; if (tailMs) setTimeout(end, tailMs); else end(); } };
};

/** getUserMedia for the mic, Web Audio for its level. */
export function browserMic(browser?: Browser): MicPort {
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let frame = 0;
  let source: MediaStreamAudioSourceNode | null = null;
  /** Records the open mic, and whether that is still being set up. Without it the browser's own recorder does. */
  let tape: Record | null = null;
  let settling = false;
  /** Hear yourself, on its way to the speakers. */
  let ear: GainNode | null = null;
  let monitoring = false;
  type Sound = { seconds: number; sound: Recording | Blob };
  // The last recording started, and its sound once it stopped: by itself too, when its mic goes away (DUB-123).
  let last: { recorder: Recorder; sound: Sound | null } | null = null;
  let pending: ((r: Sound) => void) | null = null;
  // Browsers start audio suspended until the page is used; resume on the first click or key.
  const wake = () => { if (audio && audio.state !== "running") void audio.resume()?.catch?.(() => {}); };
  /** When the open mic last gave any sound at all. */
  let heardAt = 0;

  // The mic asked for with open, until close: let go while the app isn't focused, on again when it is (DUB-92).
  let wanted: { deviceId: string | null; onLevel: Parameters<MicPort["open"]>[1]; onBack?: (s: MicState) => void } | null = null;
  // On only while it's used, on a phone (DUB-197), and whether this page was let use it already.
  let sparing = false;
  let granted = false;
  /** Which one that was: a browser can ask for each. */
  let grantedFor: string | null = null;
  // Let go because the app isn't focused, or it isn't used.
  let resting = false;
  // A take is on its way or a recording waits for the mic: it stays on without focus.
  let held = false;
  let queued = false;
  /** Where the recording that waits goes back to. */
  let queuedSince: number | undefined;
  /** How often the mic was held for a take: the end of one doesn't let go of it for the next (DUB-213). */
  let holds = 0;
  let turning: Promise<MicState> = Promise.resolve("missing");
  let waiters: (() => void)[] = [];
  const left = () => document.hidden || !document.hasFocus();
  const recording = () => !!last?.recorder.recording();
  const busy = () => held || queued || recording();
  const unused = () => !busy() && (left() || (sparing && !monitoring));
  const wakeWaiters = () => { const all = waiters; waiters = []; for (const w of all) w(); };

  /** Lets the mic go when the app is left or it isn't used, and turns it on again on return or for its next use. */
  function look() {
    wakeWaiters();
    if (!wanted) return;
    if (unused()) {
      if (!stream) return;
      release();
      resting = true;
      wanted.onLevel(0, 0);
    } else if (resting) {
      resting = false;
      again();
    }
  }

  /** Opens the wanted mic again and says how that went. */
  function again() {
    const w = wanted;
    if (!w) return;
    release();
    const mine = round;
    turning = turnOn(w.deviceId, w.onLevel);
    void turning.then((s) => { if (wanted === w && mine === round) w.onBack?.(s); });
  }

  // How the last try ended, null while it goes on; and whether the default mic stands in for the picked one (DUB-123).
  let answer: MicState | null = null;
  let standIn = false;

  /** A mic was plugged in or out: takes the picked one once it's there, and any when there was none. Never in a recording. */
  async function devicesChanged() {
    const worth = () => !!wanted && !resting && !busy() && (stream ? standIn : answer === "missing");
    if (!worth()) return;
    if (stream) {
      const all = await navigator.mediaDevices.enumerateDevices();
      if (!worth() || !all.some((d) => d.kind === "audioinput" && d.deviceId === wanted?.deviceId)) return;
    }
    again();
  }

  function watch(on: boolean) {
    const set = on ? "addEventListener" : "removeEventListener";
    window[set]("focus", look);
    window[set]("blur", look);
    document[set]("visibilitychange", look);
    navigator.mediaDevices?.[set]?.("devicechange", devicesChanged);
  }

  // Counts opens and closes: a mic that was allowed only after a newer one was asked for is turned off at once.
  let round = 0;

  /** Turns the open mic off, leaving Hear yourself as it is for the next one. */
  function release() {
    round++;
    shut();
    queued = false;
    wakeWaiters();
  }

  function shut() {
    cancelAnimationFrame(frame);
    for (const e of WAKES) removeEventListener(e, wake, true);
    if (recording()) last!.recorder.stop();
    source = null;
    tape = null;
    settling = false;
    ear = null;
    stream?.getTracks().forEach((t) => t.stop());
    void audio?.close();
    stream = null;
    audio = null;
  }

  /** Whether the open mic gives nothing, in Safari: only asking for it again helps. */
  const dead = () => !!stream && !settling && isAppleWebKit(navigator.userAgent) &&
    (stream.getTracks().some((t) => t.muted) || audio?.state !== "running" || performance.now() - heardAt > DEAD_MS);

  /** Waits until the mic just turned on gives sound: false when none came. Audio that stands still can't tell. */
  async function gives(analyser: AnalyserNode, mine: number): Promise<boolean> {
    const samples = new Float32Array(analyser.fftSize);
    const until = performance.now() + DEAD_MS;
    while (mine === round) {
      analyser.getFloatTimeDomainData(samples);
      if (samples.some((x) => x !== 0)) return true;
      if (performance.now() >= until) return audio?.state !== "running";
      await new Promise((done) => setTimeout(done, LOOK_MS));
    }
    return true;
  }

  async function turnOn(deviceId: string | null, onLevel: Parameters<MicPort["open"]>[1], second = false): Promise<MicState> {
    const mine = round;
    const over = (s: MicState) => { if (mine === round) answer = s; return s; };
    answer = null;
    standIn = false;
    let ask = deviceId;
    if (!navigator.mediaDevices?.getUserMedia) return over(browser ? "unsupported" : "missing");
    while (!stream) {
      while (left() && !busy() && mine === round) await new Promise<void>((done) => waiters.push(done));
      if (mine !== round) return "allowed";
      if (granted && grantedFor === deviceId && unused()) { resting = true; return over("allowed"); }
      try {
        const audioOpts: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        if (ask) audioOpts.deviceId = { exact: ask };
        const got = await navigator.mediaDevices.getUserMedia({ audio: audioOpts });
        if (mine !== round) { got.getTracks().forEach((t) => t.stop()); return "allowed"; }
        granted = sparing;
        grantedFor = deviceId;
        // Left while it was turning on (the browser's question takes the focus too): off again until the return. Not used:
        // off until it is.
        if (unused()) got.getTracks().forEach((t) => t.stop());
        else {
          stream = got;
          for (const t of got.getTracks()) t.onended = () => { if (stream === got) { onLevel(0, 0); again(); } };
        }
      } catch (e) {
        const name = (e as DOMException).name;
        const gone = name === "NotFoundError" || name === "OverconstrainedError";
        if (gone && ask && mine === round) { ask = null; standIn = true; continue; }
        if (mine === round) queued = held = granted = false;
        return over(gone ? "missing" : browser && isInsideApp(navigator.userAgent) ? "unsupported" : "blocked");
      }
    }
    audio = new AudioContext();
    // An iPhone stops it later too, for a call or another app.
    audio.onstatechange = wake;
    wake();
    for (const e of WAKES) addEventListener(e, wake, true);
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
      if (peak > 0) heardAt = performance.now();
      // RMS of speech is about 0.05 to 0.2: scale so talking fills most of the meter.
      onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 5), Math.min(1, peak));
      frame = requestAnimationFrame(tick);
    };
    tick();
    settling = true;
    // Closed meanwhile, it fails.
    const made = await webAudioTape(audio, source).catch(() => null);
    if (mine !== round) return "allowed";
    if (isAppleWebKit(navigator.userAgent) && !second && !(await gives(analyser, mine))) {
      shut();
      return turnOn(deviceId, onLevel, true);
    }
    if (mine !== round) return "allowed";
    heardAt = performance.now();
    tape = made;
    settling = false;
    if (queued) { queued = false; begin(queuedSince); }
    return over("allowed");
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
  async function read(blob: Recording | Blob): Promise<Recording> {
    if (!(blob instanceof Blob)) return blob;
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

  function begin(since?: number) {
    if (!stream) return;
    // Audio that stands still hears nothing.
    const web = tape && audio?.state === "running" ? tape : null;
    void audio?.resume();
    const started = performance.now();
    const recorder = (web ?? mediaRecorder(stream))((sound) => {
      mine.sound = { seconds: (performance.now() - started) / 1000, sound };
      if (last === mine) pending?.(mine.sound);
    }, since);
    const mine: NonNullable<typeof last> = last = { recorder, sound: null };
  }

  /** Stops the recording and hands over its sound, once. */
  function finish(then: (r: Sound) => void, tailMs = 0) {
    // Stopped before the mic was on: it doesn't begin then.
    queued = false;
    pending = (r) => { pending = null; last = null; then(r); };
    if (!last) pending({ seconds: 0, sound: new Blob() });
    else if (last.sound) pending(last.sound);
    else if (recording()) last.recorder.stop(tailMs);
    // Else it's stopping by itself: its sound is on the way.
  }

  /** The recording is done with: without focus, the mic goes now. Not when the next one holds it already. */
  const ended = (of: number) => () => {
    if (of !== holds) return;
    held = queued = false;
    look();
  };

  return {
    browser,
    open(deviceId, onLevel, onBack) {
      release();
      if (!wanted) watch(true);
      wanted = { deviceId, onLevel, onBack };
      resting = false;
      return (turning = turnOn(deviceId, onLevel));
    },
    hold(on) {
      held = on;
      if (on) holds++;
      // It went away without saying so, or would be late.
      if (on && stream && !settling && (isWebKitGtk(navigator.userAgent) || stream.getTracks().some((t) => t.readyState === "ended"))) again();
      else if (on && dead()) again();
      look();
      return stream && !settling ? null : turning;
    },
    onlyInUse(on) {
      sparing = on;
      if (!on) granted = false;
      look();
    },
    used: () => (browser === "firefox" && stream?.getAudioTracks?.()[0]?.getSettings?.().deviceId) || null,
    async devices() {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications")
        .map((d) => ({ id: d.deviceId, label: d.label }));
    },
    onDevices(changed) {
      navigator.mediaDevices?.addEventListener?.("devicechange", changed);
      return () => navigator.mediaDevices?.removeEventListener?.("devicechange", changed);
    },
    close() {
      if (wanted) watch(false);
      wanted = null;
      resting = held = monitoring = false;
      release();
    },
    startRecording(since) {
      last = null;
      if (resting) { held = true; look(); }
      // Test mic; a take asked for it already.
      else if (!held && dead()) again();
      // Just back, or on for this: it starts once the mic is on.
      if (!stream || settling) { queued = !!wanted; queuedSince = since; }
      else begin(since);
    },
    stopTake() {
      // Held until the sound is read: letting the mic go closes the audio that reads it.
      held = true;
      return new Promise<Recording>((done) => {
        // Stopped as it began, or with a microphone that gave nothing, the file can't be read: it has no sound (DUB-123).
        finish(({ sound }) => void read(sound).then(done, () => done({ rate: 48_000, samples: new Float32Array(0) })), TAIL_MS);
      }).finally(ended(holds));
    },
    stopRecording() {
      // Held until the sound is read, as for a take.
      held = true;
      return new Promise<MicClip>((done) => {
        finish(async ({ seconds, sound: heard }) => {
          // One channel plays on both speakers, also when the mic came in on one side only (DUB-108).
          const samples = await read(heard).catch(() => null);
          const sound = samples ? wav(samples) : heard as Blob;
          const el = new Audio(URL.createObjectURL(sound));
          done({
            seconds,
            silent: !!samples && isSilent(samples.samples),
            // Paused before it began: not a failure.
            play: (onEnd) => {
              el.onended = onEnd;
              return el.play().catch((e: DOMException) => { if (e.name !== "AbortError") throw e; });
            },
            pause: () => el.pause(),
            position: () => seconds ? Math.min(1, el.currentTime / seconds) : 0,
          });
        });
      }).finally(ended(holds));
    },
    monitor(on) {
      monitoring = on;
      if (sparing) look();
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

/** The last name: this tab's own first, as two players can share a browser (DUB-216), else the browser's. */
export function browserNames(key = "letsdubit.name"): NameStore {
  return {
    load: () => { try { return sessionStorage.getItem(key) ?? localStorage.getItem(key) ?? ""; } catch { return ""; } },
    save: (name) => { try { sessionStorage.setItem(key, name); localStorage.setItem(key, name); } catch { /* private mode: forget it */ } },
  };
}

/** The microphone picked last time, in local storage. */
export function browserMicChoice(key = "letsdubit.mic"): MicChoice {
  return {
    load: () => { try { return localStorage.getItem(key); } catch { return null; } },
    save: (id, name) => {
      try {
        for (const [k, v] of [[key, id], [`${key}.name`, id && name]] as const) if (v) localStorage.setItem(k, v); else localStorage.removeItem(k);
      } catch { /* private mode: forget it */ }
    },
    name: () => { try { return localStorage.getItem(`${key}.name`); } catch { return null; } },
  };
}

/** The app's language, in local storage. */
export function browserLanguage(key = "letsdubit.language"): LanguageChoice {
  return {
    load: () => { try { return localStorage.getItem(key); } catch { return null; } },
    save: (code) => { try { localStorage.setItem(key, code); } catch { /* private mode: forget it */ } },
    system: () => navigator.languages,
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

/** The code in a join link: /j/KXR-428. One that can't be read stays as it came, so the form can say so (DUB-129). */
export function joinCodeFrom(path: string): string | undefined {
  const m = /^\/j\/([^/]+)\/?$/i.exec(path);
  if (!m || isLocalLink(path)) return undefined;
  let code = m[1];
  try { code = decodeURIComponent(code); } catch { /* as it is */ }
  return codeIn(code) ?? code;
}

/** A reload doesn't offer the code of a party that is over (DUB-129). The rest of the address stays. */
export function forgetJoinCode() {
  const url = new URL(location.href);
  if (joinCodeFrom(url.pathname)) url.pathname = "/";
  url.searchParams.delete("code");
  history.replaceState(history.state, "", url);
}

/** The party server this page was opened for: /j/local is its own server; else ?server=… (DUB-31). */
export function pageServer(loc: { pathname: string; search: string; protocol: string; host: string } = location): string | undefined {
  if (isLocalLink(loc.pathname)) return serverFrom("?server=local", loc);
  return serverFrom(loc.search, loc);
}

/** Opens the desktop app from the page (DUB-201). By itself only on a fresh visit, where a missing app goes unnoticed: Safari
 *  shows an error. An iPad says it is a Mac, but Macs have no touch screen. */
export function appOpener(agent = navigator.userAgent, touch = navigator.maxTouchPoints,
  visit = (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type): AppOpener | undefined {
  if (/Android|iPhone|iPad|iPod|Mobile/.test(agent) || (/Macintosh/.test(agent) && touch > 1)) return undefined;
  return { open: (link) => location.assign(link), byItself: visit === "navigate" && browserOf(agent) !== "safari" };
}

export function browserPlatform(player?: PlayerPort, relayUrl?: string): Platform {
  return {
    device: "browser",
    clipboard: browserClipboard,
    player,
    mic: browserMic(browserOf(navigator.userAgent)),
    beep: webAudioBeep(),
    names: browserNames(),
    micChoice: browserMicChoice(),
    language: browserLanguage(),
    takeShelf: browserTakeShelf(),
    joinCode: joinCodeFrom(location.pathname) ?? codeFrom(location.search),
    forgetJoinCode,
    app: appOpener(),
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
  return code && code !== "null" ? codeIn(code) ?? code : undefined;
}
