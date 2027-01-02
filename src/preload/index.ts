import { contextBridge, ipcRenderer } from "electron"
import type { Bridge } from "../shared/types"

const ask = (name: string) => (...args: unknown[]) => ipcRenderer.invoke("ask", name, ...args)
function listen<T>(channel: string) {
  return (listener: (value: T) => void) => {
    const wrapped = (_event: unknown, value: T) => listener(value)
    ipcRenderer.on(channel, wrapped)
    return () => void ipcRenderer.off(channel, wrapped)
  }
}

const bridge: Bridge = {
  state: () => ipcRenderer.invoke("state"),
  day: (back) => ipcRenderer.invoke("day", back),
  onState: listen("state"),
  onRename: listen("rename"),
  onUsage: listen("usage"),
  onSay: listen("say"),
  add: ask("add"),
  rename: ask("rename"),
  place: ask("place"),
  show: ask("show"),
  activate: ask("activate"),
  layout: ask("layout"),
  open: ask("open"),
  reload: ask("reload"),
  mute: ask("mute"),
  freeze: ask("freeze"),
  menu: ask("menu"),
  onSheet: listen("sheet"),
  choose: (...args) => ipcRenderer.invoke("choose", ...args),
  answer: (id, value) => ipcRenderer.invoke("answer", id, value),
  settings: ask("settings"),
  cover: ask("cover"),
  logs: ask("logs"),
  update: ask("update"),
  signIn: ask("signIn"),
  signOut: ask("signOut"),
  addChannel: ask("addChannel"),
  setMost: ask("setMost"),
  setExchange: ask("setExchange"),
  report: (platform, days) => ipcRenderer.invoke("report", platform, days),
  species: () => ipcRenderer.invoke("species"),
  quote: (asked) => ipcRenderer.invoke("quote", asked),
  importPrices: ask("importPrices"),
  removeChannel: ask("removeChannel"),
  placeChannel: ask("placeChannel"),
  showChannel: ask("showChannel"),
  farm: ask("farm"),
  farmNow: ask("farmNow"),
  passChannel: ask("passChannel"),
  onPlatform: listen("platform"),
  onAccounts: listen("accounts"),
}

contextBridge.exposeInMainWorld("deck", bridge)
