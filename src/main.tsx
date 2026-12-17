import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PrintWindow } from "./PrintWindow";
import { App } from "./App";
import "./style.css";

createRoot(document.getElementById("root")!).render(<StrictMode>{new URLSearchParams(location.search).has("print") ? <PrintWindow /> : <App />}</StrictMode>);
