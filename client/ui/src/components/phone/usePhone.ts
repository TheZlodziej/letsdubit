import { useSyncExternalStore } from "react";
import { isTyping } from "../keys";

/** A phone (DUB-197): upright or a narrow window, or a touch screen as low as a phone's is sideways. */
export const PHONE = "(max-width: 640px), (max-height: 500px) and (pointer: coarse)";

const query = () => (typeof window === "undefined" ? undefined : window.matchMedia?.(PHONE));
let phone: boolean | null = null;
/** Not while something is typed: a screen keyboard makes the window low, and the other screens would take it away (DUB-213). */
const now = () => (phone !== null && isTyping(document.activeElement) ? phone : (phone = !!query()?.matches));
const subscribe = (changed: () => void) => {
  const q = query();
  // The field still has the focus while it loses it.
  const left = () => setTimeout(changed);
  q?.addEventListener("change", changed);
  document.addEventListener("focusout", left);
  return () => { q?.removeEventListener("change", changed); document.removeEventListener("focusout", left); phone = null; };
};

/** Whether the phone's screens are the ones to show. */
export const usePhone = (): boolean => useSyncExternalStore(subscribe, now);
