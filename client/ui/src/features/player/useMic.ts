import { useEffect, useState } from "react";
import type { MicChoice, MicDevice, MicPort, MicState } from "../../ports";

export interface Mic {
  /** "asking" until the browser answers. */
  state: MicState | "asking";
  devices: MicDevice[];
  device: string | null;
  /** null: the default one. */
  choose: (id: string | null) => void;
  /** 0 to 1. */
  level: number;
  /** It gives no sound at all (DUB-132). */
  silent?: boolean;
  /** For Test mic and Hear myself. */
  port?: MicPort;
  /** Asks for the mic again (blocked or missing). */
  retry: () => void;
}

/** Keeps a mic open while `port` is given, and remembers the pick. */
export function useMic(port: MicPort | undefined, choice?: MicChoice): Mic {
  const [state, setState] = useState<Mic["state"]>("asking");
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [device, setDevice] = useState<string | null>(() => choice?.load() ?? null);
  const [level, setLevel] = useState(0);
  const [silent, setSilent] = useState(false);
  const [asked, setAsked] = useState(0);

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
      setState(s);
      await list();
    };
    setSilent(false);
    let quiet = false;
    void port.open(device, (l, _, none = false) => {
      if (!live) return;
      setLevel(l);
      setSilent(none);
      // Some systems don't say that one was plugged in.
      if (none && !quiet) void list();
      quiet = none;
    }, heard).then(heard);
    const off = port.onDevices(() => void list());
    return () => { live = false; off(); };
  }, [port, device, asked]);
  // Closed only when it's done with: another mic takes the open one's place, so Hear myself goes on (Jakub, 22 Dec).
  useEffect(() => () => port?.close(), [port]);

  const choose = (id: string | null) => {
    choice?.save(id);
    setDevice(id);
  };
  const retry = () => { setState("asking"); setAsked((n) => n + 1); };
  return { state, devices, device, choose, level, silent, port, retry };
}

/** Says whether Audio is among the sections or steps on screen, and that it isn't once they're left (DUB-105). */
export function useAudioShown(shown: { title: string }[], onMic?: (shown: boolean) => void) {
  const audio = shown.some((s) => s.title === "Audio");
  useEffect(() => {
    if (!audio) return;
    onMic?.(true);
    return () => onMic?.(false);
  }, [audio, onMic]);
}
