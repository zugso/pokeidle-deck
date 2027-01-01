import type { Platform } from "../../shared/types"
import { channelName } from "./rules"

/** Um streamer do PokeIdle. `on`: o canal já dá o bônus por pontos. */
export type Partner = { name: string; title: string; live: boolean | null; on: boolean }
export type Partners = Partial<Record<Platform, Partner[]>>

/** A lista que o jogo mostra nas janelas Twitch e Kick, só enquanto a pessoa está com uma delas aberta. Nada mais é lido. */
export const LISTS = `(() => {
  const read = (box, row) => [...document.querySelectorAll(box + " " + row)].map((one) => ({
    link: one.getAttribute("href"),
    title: one.querySelector(".tw-canal-nome, .kk-canal-nome")?.textContent,
    live: one.classList.contains("ao-vivo"),
    on: one.classList.contains("com-pontos"),
  }))
  return { twitch: read("#tw-corpo", "a.tw-canal"), kick: read("#kk-corpo", "a.kk-canal") }
})()`

/** Aceita só o que é mesmo um canal. Uma lista vazia não quer dizer que os streamers sumiram. */
export function readPartners(value: unknown): Partners | null {
  const found: Partners = {}
  for (const platform of ["twitch", "kick"] as const) {
    const rows = (value as Record<string, unknown> | null)?.[platform]
    const list = new Map<string, Partner>()
    for (const one of Array.isArray(rows) ? rows.slice(0, 200) : []) {
      const name = typeof one?.link === "string" ? channelName(platform, one.link) : null
      const title = typeof one?.title === "string" ? one.title.trim().slice(0, 40) : ""
      if (name) list.set(name, { name, title: title || name, live: one.live === true, on: one.on === true })
    }
    if (list.size) found[platform] = [...list.values()]
  }
  return Object.keys(found).length ? found : null
}
