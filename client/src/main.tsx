import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { preloadPixelAssets } from "./lib/pixelAssets";
import "./index.css";

// Os sprites dos personagens são usados já na Praça e na Sala, não só na arena.
preloadPixelAssets();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
