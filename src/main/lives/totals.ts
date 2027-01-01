import type { Gain, Platform, Report } from "../../shared/types"

const KEEP = 90
const dayOf = (now: number, back = 0) => {
  const at = new Date(now)
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate() - back)
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-")
}
const good = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0)
const object = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {})

type Days = Record<string, Partial<Record<Platform, Record<string, Gain>>>>

/** Pontos, baús e tempo assistido de cada canal, por dia, no horário do computador. */
export class Totals {
  #days: Days = {}
  #dirty = false

  constructor(saved: unknown, private readonly save: (data: unknown) => void) {
    for (const [day, platforms] of Object.entries(object(object(saved).days))) {
      if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue
      for (const platform of ["twitch", "kick"] as const) {
        for (const [channel, value] of Object.entries(object(object(platforms)[platform]))) {
          const one = object(value)
          this.#at(day, platform, channel, { points: good(one.points), chests: good(one.chests), watched: good(one.watched) })
        }
      }
    }
  }

  add(platform: Platform, channel: string, gain: Partial<Gain>, now: number) {
    this.#at(dayOf(now), platform, channel, { points: 0, chests: 0, watched: 0, ...gain })
    const oldest = dayOf(now, KEEP - 1)
    for (const day of Object.keys(this.#days)) if (day < oldest) delete this.#days[day]
    this.#dirty = true
  }

  sum(platform: Platform, days: number, now: number, channel?: string): Gain {
    const first = dayOf(now, days - 1)
    const last = dayOf(now)
    const all: Gain = { points: 0, chests: 0, watched: 0 }
    for (const [day, platforms] of Object.entries(this.#days)) {
      if (day < first || day > last) continue
      for (const [name, one] of Object.entries(platforms[platform] ?? {})) {
        if (channel !== undefined && name !== channel) continue
        for (const key of ["points", "chests", "watched"] as const) all[key] += one[key]
      }
    }
    return all
  }

  /** Cada dia do período, com o canal que mais rendeu, e os canais em ordem. */
  report(platform: Platform, days: number, now: number): Report {
    const sum = new Map<string, number>()
    const list = Array.from({ length: days }, (_, i) => {
      const day = dayOf(now, days - 1 - i)
      const one = { day, points: 0, chests: 0, watched: 0, top: null as Report["days"][number]["top"] }
      for (const [name, gain] of Object.entries(this.#days[day]?.[platform] ?? {})) {
        for (const key of ["points", "chests", "watched"] as const) one[key] += gain[key]
        if (gain.points > (one.top?.points ?? 0)) one.top = { name, points: gain.points }
        if (gain.points) sum.set(name, (sum.get(name) ?? 0) + gain.points)
      }
      return one
    })
    return { days: list, channels: [...sum].map(([name, points]) => ({ name, points })).sort((a, b) => b.points - a.points) }
  }

  /** Grava se algo mudou. */
  flush() {
    if (!this.#dirty) return
    this.#dirty = false
    this.save({ days: this.#days })
  }

  #at(day: string, platform: Platform, channel: string, gain: Gain) {
    const channels = ((this.#days[day] ??= {})[platform] ??= {})
    const one = (channels[channel] ??= { points: 0, chests: 0, watched: 0 })
    for (const key of ["points", "chests", "watched"] as const) one[key] += gain[key]
  }
}
