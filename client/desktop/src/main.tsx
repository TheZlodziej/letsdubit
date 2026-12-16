// Composition root for the desktop build: picks the Tauri adapters, then renders the shared UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@letsdubit/ui/App";
import { tauriPlatform } from "@letsdubit/ui/adapters/tauri";
import { carryOverKeys } from "@letsdubit/ui/adapters/browser";

carryOverKeys();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={tauriPlatform()} />
  </StrictMode>,
);
