// Composition root for the web build: the browser adapters, the WebAssembly
// player core, then the shared UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@letsdubit/ui/App";
import { browserPlatform, refuseFiles } from "@letsdubit/ui/adapters/browser";
import { wasmPlayer } from "@letsdubit/ui/adapters/wasm";
import init, { PlayerClient } from "./wasm/letsdubit_wasm.js";
import { relayUrl } from "./relay";

refuseFiles();
await init();
const relay = relayUrl();
const player = wasmPlayer((url, code, name, key, last) => new PlayerClient(url, code, name, key, last), relay);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={browserPlatform(player, relay)} />
  </StrictMode>,
);
