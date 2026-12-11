import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { httpHost } from "../host/httpHost";
import { App } from "./App";

// In the desktop app the preload script provides window.ymHost.
const host = window.ymHost ?? httpHost;
createRoot(document.getElementById("root")!).render(<App host={host} />);
