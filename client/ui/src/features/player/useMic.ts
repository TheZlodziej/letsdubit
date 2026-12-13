import { useEffect, useRef, useState } from "react";
import type { MicDevice, MicPort, MicState } from "../../ports";

export interface Mic {
  /** "asking" until the browser answers. */
  state: MicState | "asking";
  devices: MicDevice[];
  device: string | null;
  choose: (id: string) => void;
  /** 0 to 1. */
  level: number;
}

/** Keeps a mic open while mounted, and tells `onReady` whether it works. */
export function useMic(port: MicPort | undefined, onReady: (ready: boolean) => void): Mic {
  const [state, setState] = useState<Mic["state"]>("asking");
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [device, setDevice] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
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
  }, [port, device]);

  return { state, devices, device, choose: setDevice, level };
}
