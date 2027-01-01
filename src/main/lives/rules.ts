import type { Platform } from "../../shared/types"

const HOST = { twitch: /^(www\.|m\.)?twitch\.tv$/, kick: /^(www\.)?kick\.com$/ }
const NAME = { twitch: /^[a-z0-9_]{2,25}$/, kick: /^[a-z0-9_-]{2,40}$/ }
/** Páginas dos sites que parecem nome de canal. */
const PAGES = new Set(["directory", "browse", "following", "settings", "login", "signup", "search", "videos", "categories", "clips", "subscriptions", "wallet", "drops", "turbo", "about", "privacy", "terms"])

/** O canal a partir de um nome, de um @nome ou de um link. */
export function channelName(platform: Platform, text: string): string | null {
  let name = text.trim()
  if (/[/.]/.test(name)) {
    try {
      const url = new URL(/^https?:\/\//i.test(name) ? name : `https://${name}`)
      if (!HOST[platform].test(url.hostname)) return null
      name = url.pathname.split("/")[1] ?? ""
    } catch {
      return null
    }
  }
  name = name.replace(/^@/, "").toLowerCase()
  return NAME[platform].test(name) && !PAGES.has(name) ? name : null
}

const TIMES: Record<string, number> = { k: 1e3, mil: 1e3, m: 1e6, mi: 1e6 }

/** O saldo como o site mostra: "1.234", "12,3 mil", "1.2K". O que não for um saldo vira `null`, nunca zero. */
export function readPoints(text: unknown): number | null {
  if (typeof text !== "string") return null
  const found = /^(\d+(?:[.,]\d+)*)\s*(k|mil|mi|m)?$/i.exec(text.trim())
  if (!found) return null
  if (!found[2]) return Number(found[1].replace(/[.,]/g, ""))
  return Math.round(Number(found[1].replace(",", ".")) * TIMES[found[2].toLowerCase()])
}

/** O que assistir. Quem já está na vez continua até sair do ar, e as vagas que sobram vão para os primeiros da fila. */
export function choose(channels: { name: string; live: boolean | null; restUntil: number }[], now: number, most = 2, current: string[] = []): string[] {
  const able = channels.filter((one) => one.live && one.restUntil <= now).map((one) => one.name)
  return [...current.filter((name) => able.includes(name)), ...able.filter((name) => !current.includes(name))].slice(0, most)
}

/** Vários canais colados de uma vez, separados por espaço, vírgula ou linha. */
export function channelNames(platform: Platform, text: string): { names: string[]; bad: string[] } {
  const parts = text.split(/[\s,;]+/).filter(Boolean)
  const found = parts.map((one) => channelName(platform, one))
  return { names: [...new Set(found.filter((one) => one !== null))], bad: parts.filter((_, i) => found[i] === null) }
}
