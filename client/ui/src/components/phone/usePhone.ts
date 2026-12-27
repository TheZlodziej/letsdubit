import { useSyncExternalStore } from "react";

/** A phone (DUB-197): upright or a narrow window, or a touch screen as low as a phone's is sideways. */
export const PHONE = "(max-width: 640px), (max-height: 500px) and (pointer: coarse)";

const query = () => (typeof window === "undefined" ? undefined : window.matchMedia?.(PHONE));
const subscribe = (changed: () => void) => {
  const q = query();
  q?.addEventListener("change", changed);
  return () => q?.removeEventListener("change", changed);
};

/** Whether the phone's screens are the ones to show. */
export const usePhone = (): boolean => useSyncExternalStore(subscribe, () => !!query()?.matches);
