import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { electronHost } from "../host/electronHost";
import { httpHost } from "../host/httpHost";
import { App } from "./App";
import { VarsWindow } from "./vars/VarsWindow";
import { SettingsWindow } from "./SettingsWindow";

// In the desktop app the preload script provides window.ymBridge.
const host = window.ymBridge ? electronHost(window.ymBridge) : httpHost;
const view = new URLSearchParams(location.search).get("view");
createRoot(document.getElementById("root")!).render(
  view === "vars" ? <VarsWindow /> : view === "settings" ? <SettingsWindow /> : <App host={host} />,
);
