// Browser platform: web APIs only.
import type { ClipboardPort, Platform } from "../../ports";

export const browserClipboard: ClipboardPort = {
  write: (text) => navigator.clipboard.writeText(text),
};

export function browserPlatform(): Platform {
  return { device: "browser", clipboard: browserClipboard };
}
