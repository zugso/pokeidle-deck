import type { Settings } from "../shared/types"

const FACTORY: Settings = { closeToTray: true, keepAwake: true, startWithWindows: false, noticeFall: true, noticeCall: true, noticeLive: false, syncChannels: true, hideFarmed: false, freezeHidden: true, compact: false }

/** Aceita só os ajustes que existem, e só ligado ou desligado. */
export function parseSettings(value: unknown, base: Settings = FACTORY): Settings {
  const from = { ...(value as Record<string, unknown>) }
  // Até a 0.2.0 havia uma chave só para os avisos.
  if (from.notices === false) from.noticeFall = from.noticeCall = false
  return Object.fromEntries(Object.entries(base).map(([key, old]) => [key, typeof from[key] === "boolean" ? from[key] : old])) as Settings
}
