// Browser platform: web APIs only (also used by the desktop WebView for the mic).
import type { ClipboardPort, MicChoice, MicPort, NameStore, Platform, PlayerPort } from "../../ports";

export const browserClipboard: ClipboardPort = {
  write: (text) => navigator.clipboard.writeText(text),
};

/** getUserMedia for the mic, Web Audio for its level. */
export function browserMic(): MicPort {
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let frame = 0;
  // Browsers start audio suspended until the page is used; resume on the first click or key.
  const wake = () => { void audio?.resume(); };

  function close() {
    cancelAnimationFrame(frame);
    removeEventListener("pointerdown", wake);
    removeEventListener("keydown", wake);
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
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const tick = () => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const s of samples) sum += s * s;
        // RMS of speech is about 0.05 to 0.2: scale so talking fills most of the meter.
        onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 5));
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
  };
}

/** The last name, in this browser's local storage. */
export function browserNames(key = "dubparty.name"): NameStore {
  return {
    load: () => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } },
    save: (name) => { try { localStorage.setItem(key, name); } catch { /* private mode: forget it */ } },
  };
}

/** The microphone picked last time, in local storage. */
export function browserMicChoice(key = "dubparty.mic"): MicChoice {
  return {
    load: () => { try { return localStorage.getItem(key); } catch { return null; } },
    save: (id) => { try { localStorage.setItem(key, id); } catch { /* private mode: forget it */ } },
  };
}

/** The code in a join link: /j/KXR-428. */
export function joinCodeFrom(path: string): string | undefined {
  const m = /^\/j\/([^/]+)\/?$/.exec(path);
  return m ? decodeURIComponent(m[1]) : undefined;
}

export function browserPlatform(player?: PlayerPort): Platform {
  return {
    device: "browser",
    clipboard: browserClipboard,
    player,
    mic: browserMic(),
    names: browserNames(),
    micChoice: browserMicChoice(),
    joinCode: joinCodeFrom(location.pathname),
  };
}
