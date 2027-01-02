import { useEffect, useRef, useState } from "react";
import { message } from "../../components/StatusBar";
import { t } from "../../language";
import type { MicChoice, MicDevice, MicPort, MicState } from "../../ports";
import { useMicPick, type OnMic } from "./useMicPick";

export interface Mic {
  /** "asking" until the browser answers. */
  state: MicState | "asking";
  devices: MicDevice[];
  device: string | null;
  /** null: the default one. */
  choose: OnMic;
  /** The picked one's name as it was last seen. */
  name: string | null;
  /** The picked one isn't connected: the default one is used. */
  away: { name: string } | null;
  /** 0 to 1. */
  level: number;
  /** For Test mic and Hear myself. */
  port?: MicPort;
  /** Asks for the mic again (blocked or missing). */
  retry: () => void;
  /** Its test gave no sound: the screen warns in its status bar until it's tested again (DUB-222). */
  silent?: boolean;
  hush?: (silent: boolean) => void;
}

/** What the status bar says about the microphone's test. */
export const micMessage = (mic?: Mic) => message("warn", mic?.silent && t("mic.silent"));

/** Keeps a mic open while `port` is given, and remembers the pick. */
export function useMic(port: MicPort | undefined, choice?: MicChoice): Mic {
  const [state, setState] = useState<Mic["state"]>("asking");
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [first] = useState(() => ({ id: choice?.load() ?? null, name: choice?.name?.() }));
  const pick = useMicPick(first, devices, (id, name) => choice?.save(id, name));
  const { device } = pick;
  const refused = useRef(pick.refused);
  refused.current = pick.refused;
  const [level, setLevel] = useState(0);
  const [asked, setAsked] = useState(0);
  const [used, setUsed] = useState<string | null>(null);
  const [silent, hush] = useState(false);

  useEffect(() => {
    if (!port) return;
    let live = true;
    // The list too, each time and as one is plugged in or out: a microphone may have come or gone (DUB-123, DUB-132).
    const list = async () => {
      const all = await port.devices();
      if (live) setDevices(all);
    };
    const heard = async (s: MicState) => {
      if (!live) return;
      setState(refused.current(s) ? "asking" : s);
      setUsed(port.used?.() ?? null);
      await list();
    };
    void port.open(device, (l) => { if (live) setLevel(l); }, heard).then(heard);
    const off = port.onDevices(() => void list());
    return () => { live = false; off(); };
  }, [port, device, asked]);
  // Closed only when it's done with: another mic takes the open one's place, so Hear myself goes on (Jakub, 22 Dec).
  useEffect(() => () => port?.close(), [port]);

  const retry = () => { setState("asking"); setAsked((n) => n + 1); };
  const choose: OnMic = (id, name) => { pick.choose(id, !!port && state === "allowed", name); hush(false); };
  // Picked in Firefox's own question, it's the one in use though nobody picked it here.
  return { state, devices, device: device ?? used, choose, name: pick.name, away: pick.away, level, port, retry, silent, hush };
}

/** Says whether Audio is among the sections or steps on screen, and that it isn't once they're left (DUB-105). */
export function useAudioShown(shown: { id: string }[], onMic?: (shown: boolean) => void) {
  const audio = shown.some((s) => s.id === "audio");
  useEffect(() => {
    if (!audio) return;
    onMic?.(true);
    return () => onMic?.(false);
  }, [audio, onMic]);
}
