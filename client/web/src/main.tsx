// Composition root for the web build: the browser adapters, the WebAssembly
// player core, then the shared UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@letsdubit/ui/App";
import { browserPlatform, carryOverKeys } from "@letsdubit/ui/adapters/browser";
import { wasmPlayer } from "@letsdubit/ui/adapters/wasm";
import init, { PlayerClient } from "./wasm/letsdubit_wasm.js";
import { relayUrl } from "./relay";

await init();
const relay = relayUrl();
const player = wasmPlayer((url, code, name) => new PlayerClient(url, code, name), relay);

carryOverKeys();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={browserPlatform(player, relay)} />
  </StrictMode>,
);
