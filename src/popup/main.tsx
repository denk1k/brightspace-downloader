import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { hydrateThemeSync } from "@/lib/theme";
import "@/styles/detent.css";
import { PopupApp } from "./PopupApp";

hydrateThemeSync();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PopupApp />
  </StrictMode>
);
