import type { Bonus, Pack } from "../../shared/types"

/** O nome de cada bônus na Kick. Canais que dão bônus de outros jogos usam nomes parecidos. */
const KINDS: [Bonus, RegExp][] = [["xp", /XP\s+Poke\s?Idle/i], ["capture", /Capture Boost/i], ["shiny", /Shiny Boost/i]]

/** Os bônus do PokeIdle entre as recompensas públicas de um canal. Só os canais oficiais têm o de XP. */
export function readPacks(answer: unknown): Pack[] {
  const data = (answer as { data?: unknown } | null)?.data
  const packs: Pack[] = []
  for (const one of Array.isArray(data) ? data : []) {
    if (typeof one?.title !== "string" || !Number.isInteger(one.cost) || one.cost <= 0) continue
    const kind = KINDS.find(([, name]) => name.test(one.title))?.[0]
    if (!kind) continue
    packs.push({ kind, hours: Number(/\((\d{1,2})\s*h\)/i.exec(one.title)?.[1] ?? 1), cost: one.cost, title: one.title, on: one.is_enabled === true && !one.is_paused && !one.is_user_input_required })
  }
  return packs.some((one) => one.kind === "xp") ? packs : []
}

/** O maior pacote que cabe: um resgate de 10 horas incomoda menos o canal que dez de uma. */
export const pick = (packs: Pack[], kind: Bonus, points: number, keep: number, hoursLeft: number): Pack | null =>
  packs.filter((one) => one.on && one.kind === kind && one.cost <= points - keep && one.hours <= hoursLeft).sort((a, b) => b.hours - a.hours || a.cost - b.cost)[0] ?? null
