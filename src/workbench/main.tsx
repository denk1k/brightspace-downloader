import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { hydrateThemeSync } from "@/lib/theme";
import "@/styles/detent.css";
import { WorkbenchApp } from "./WorkbenchApp";

hydrateThemeSync();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WorkbenchApp />
  </StrictMode>
);
