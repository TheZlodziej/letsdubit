// A phone (DUB-197): jsdom has no matchMedia, which reads as a wide window.
import { vi } from "vitest";
import { PHONE } from "../../../client/ui/src/components/phone/usePhone";

export function onPhone() {
  const heard = new Set<() => void>();
  const phone = { on: true };
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query === PHONE && phone.on; },
    addEventListener: (_: string, l: () => void) => heard.add(l), removeEventListener: (_: string, l: () => void) => heard.delete(l),
  }));
  return { widen() { phone.on = false; heard.forEach((l) => l()); } };
}
