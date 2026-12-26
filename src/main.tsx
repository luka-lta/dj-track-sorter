import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/instrument-sans";
import "./index.css";
import { App } from "./App";
import { Toaster } from "@/components/ui/sonner";

// Steuert den Platz für die Fensterknöpfe, die je nach System woanders sitzen.
document.documentElement.dataset.platform = window.djApi.platform;

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App />
    <Toaster theme="dark" position="bottom-right" offset={{ bottom: 112, right: 20 }} />
  </StrictMode>,
);
