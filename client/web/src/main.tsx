// Composition root for the web build: picks the browser adapters, then renders the shared UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@dubparty/ui/App";
import { browserPlatform } from "@dubparty/ui/adapters/browser";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={browserPlatform()} />
  </StrictMode>,
);
