import { createRoot } from "react-dom/client"
import type { Bridge } from "../../shared/types"
import { App } from "./App"
import { Overlay } from "./Overlay"
import "./app.css"

declare global {
  interface Window {
    deck: Bridge
  }
}

createRoot(document.getElementById("root")!).render(location.hash === "#camada" ? <Overlay /> : <App />)
