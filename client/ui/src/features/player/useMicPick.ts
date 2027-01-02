import { useRef, useState } from "react";
import type { MicChoice, MicDevice, MicState } from "../../ports";

/** Tells that a microphone was picked; null is the default one. */
export type OnMic = MicChoice["save"];

/** The microphone that is picked. One the browser was told not to use goes back to the one before (DUB-221). */
export function useMicPick(first: { id: string | null; name?: string | null }, devices: MicDevice[], onPick?: OnMic) {
  const [device, setDevice] = useState(first);
  const before = useRef<typeof device | null>(null);
  const set = (to: typeof device) => { setDevice(to); onPick?.(to.id, to.name ?? undefined); };
  return {
    device: device.id,
    name: device.name ?? null,
    /** Its name, when it isn't connected: another one is used then. */
    away: device.id && devices.length && !devices.some((d) => d.id === device.id) ? { name: device.name ?? "" } : null,
    /** `works`: the one before is allowed. */
    choose: (id: string | null, works: boolean, name = devices.find((d) => d.id === id)?.label) => {
      before.current = works ? device : null;
      set({ id, name });
    },
    /** What opening it gave; true when it goes back to the one before. */
    refused: (state: MicState) => {
      const back = state === "blocked" ? before.current : null;
      before.current = null;
      if (back) set(back);
      return !!back;
    },
  };
}
