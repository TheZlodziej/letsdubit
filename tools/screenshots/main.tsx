// The app with the tests' stand-ins and a scene of Sintel, for take.mjs to photograph. `?browser` is a player's web app.
import { createRoot } from "react-dom/client";
import { App } from "../../client/ui/src/App";
import { setLanguage } from "../../client/ui/src/language";
import type { ClipFile, Line, Platform } from "../../client/ui/src/ports";
import { FakeBeep, FakeExport, FakeVideos, JAKUB, browser, playDesktop, type FakeMic } from "../../tests/ui/fakes/platform";
import { CODE, PROJECT, script } from "./scene";

setLanguage("en");
const VIDEO = "/sintel.webm";

/** How loud the video is, 50 bytes a second. */
async function loudness(): Promise<Uint8Array> {
  const sound = await new OfflineAudioContext(1, 1, 8_000).decodeAudioData(await (await fetch(VIDEO)).arrayBuffer());
  const samples = sound.getChannelData(0), step = sound.sampleRate / 50;
  return Uint8Array.from({ length: Math.floor(samples.length / step) }, (_, i) => {
    let top = 0;
    for (let n = Math.floor(i * step); n < (i + 1) * step; n++) top = Math.max(top, Math.abs(samples[n] ?? 0));
    return Math.min(255, top ** 1.15 * 330);
  });
}
const wave = await loudness();
const part = (fromMs: number, toMs: number) => wave.slice(Math.round(fromMs / 20), Math.round(toMs / 20));
const line = (id: string) => script.lines.find((l) => l.id === id)!;

/** Someone speaks into the microphone. */
function speak(mic: FakeMic) {
  let i = Math.round(line("6").startMs / 20);
  setInterval(() => { const v = wave[(i += 2) % wave.length] / 255; mic.level?.(v, v); }, 40);
}

function player() {
  const b = browser(CODE, "Sam");
  const clip = (l: Line): ClipFile => ({ line: { ...l, character: "Sintel" }, url: `${VIDEO}?${l.id}`, leadMs: l.startMs, voice: null });
  b.player.clipFiles = script.lines.filter((l) => l.character === "sintel").map(clip);
  return b;
}

function host() {
  const d = playDesktop({ profile: { ...JAKUB, name: "Ola", relayUrl: "wss://play.letsdubit.pl/relay", webUrl: "https://play.letsdubit.pl" } });
  d.projects.rows = [{ id: "a", name: PROJECT, lengthMs: 100_000, editedMs: Date.now(), state: "ready", percent: null, characters: 3, lines: script.lines.length, sizeBytes: 42e6 }];
  d.projects.scripts.a = structuredClone(script);
  d.projects.videoUrl = async () => VIDEO;
  d.projects.waveform = async () => wave as Uint8Array<ArrayBuffer>;
  d.projects.originals = async () => script.lines.map((l) => ({ line: l.id, character: l.character!, fromMs: l.startMs, toMs: l.endMs, url: VIDEO, wave: part(l.startMs, l.endMs) }));
  d.takes.lines.a = script.lines;
  // The takes saved beforehand stay when the game starts.
  d.takes.start = async () => {};
  d.takes.waveform = async (_, id) => part(line(id).startMs, line(id).endMs) as Uint8Array<ArrayBuffer>;
  d.takes.audioUrl = async () => VIDEO;
  const exporter = new FakeExport();
  exporter.infoOf = { ...exporter.infoOf, folder: "C:\\Users\\Ola\\Videos\\Let's dub it!", name: `${PROJECT} 2027-01-01`, project: PROJECT,
    voices: ["Shaman, Ola", "Sintel, Sam", "Scales, Max"], characters: script.characters.map(({ id, name }) => ({ id, name, muted: false })),
    split: true, originalLines: 0, sizes: { video: 38e6, subtitles: 1_200, voices: 6e6, original: 40e6 } };
  exporter.previewOf = VIDEO;
  const platform: Platform = { ...d.platform, exporter, videos: new FakeVideos(), beep: new FakeBeep() };
  return { ...d, platform, exporter };
}

const fakes = new URLSearchParams(location.search).has("browser") ? player() : host();
speak(fakes.mic);
Object.assign(window, { fakes, script });
createRoot(document.getElementById("root")!).render(<App platform={fakes.platform} />);
