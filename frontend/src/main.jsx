import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import { startInstall } from "./lib/install";
import { startOfflineSync } from "./lib/offline";
import { startVisits } from "./lib/visits";

startInstall();
startOfflineSync();
startVisits();

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);