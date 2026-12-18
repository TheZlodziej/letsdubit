import { useEffect, useRef, useState } from "react";
import type { MicChoice, MicDevice, MicPort, MicState } from "../../ports";

export interface Mic {
  /** "asking" until the browser answers. */
  state: MicState | "asking";
  devices: MicDevice[];
  device: string | null;
  choose: (id: string) => void;
  /** 0 to 1. */
  level: number;
  /** For Test mic and Hear myself. */
  port?: MicPort;
  /** Asks for the mic again (blocked or missing). */
  retry: () => void;
}

/** Keeps a mic open while `port` is given, tells `onReady` whether it works, and remembers the pick. */
export function useMic(port: MicPort | undefined, onReady: (ready: boolean) => void, choice?: MicChoice): Mic {
  const [state, setState] = useState<Mic["state"]>("asking");
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [device, setDevice] = useState<string | null>(() => choice?.load() ?? null);
  const [level, setLevel] = useState(0);
  const [asked, setAsked] = useState(0);
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    if (!port) return;
    let live = true;
    port.open(device, (l) => { if (live) setLevel(l); }).then(async (s) => {
      if (!live) return;
      setState(s);
      ready.current(s === "allowed");
      if (s === "allowed") {
        const list = await port.devices();
        if (live) setDevices(list);
      }
    });
    return () => { live = false; port.close(); };
  }, [port, device, asked]);

  const choose = (id: string) => {
    choice?.save(id);
    setDevice(id);
  };
  const retry = () => { setState("asking"); setAsked((n) => n + 1); };
  return { state, devices, device, choose, level, port, retry };
}
