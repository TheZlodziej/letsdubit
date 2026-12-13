// Composition root for the desktop build: picks the adapters, then renders the shared UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@dubparty/ui/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
