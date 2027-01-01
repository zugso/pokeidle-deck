import type { AccountView, Gain, Platform } from "./types"

export type Why = "offline" | "site" | "crash" | "hung"
/**
 * O que aconteceu, e em qual faixa. `who` é o nome da conta, o canal, ou o texto do aviso.
 * chest: baú. fall: queda. live e end: um canal entrou ao vivo ou saiu. call: o farm parou e espera a pessoa. app: o Deck abriu.
 */
export type Happening = { at: number; lane: string; kind: "chest" | "fall" | "live" | "end" | "call" | "app"; who: string; why?: Why; back?: number; /** A conta foi fechada antes de voltar. */ ended?: number }
export type Span = { label: string; from: number; to: number }
export type Lane = { key: string; name: string; spans: Span[] }
export type Day = {
  start: number
  end: number
  /** A hora de agora, se for hoje. */
  now: number | null
  /** Quantos dias para trás há história. */
  oldest: number
  lanes: Lane[]
  events: Happening[]
  gains: Record<Platform, Gain>
}
export type Row = { events: Happening[] }

const two = (value: number) => String(value).padStart(2, "0")
const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`
const SITE: Record<string, string> = { twitch: "na Twitch", kick: "na Kick" }
const WHY: Record<Why, string> = { offline: "ficou sem conexão", site: "encontrou o site do jogo fora do ar", crash: "fechou sozinha", hung: "parou de responder" }

/** "11:24", para tabelas. */
export const clock = (at: number) => `${two(new Date(at).getHours())}:${two(new Date(at).getMinutes())}`

/** "11h24", para frases. */
export function moment(at: number): string {
  const [hours, minutes] = [new Date(at).getHours(), new Date(at).getMinutes()]
  return minutes ? `${hours}h${two(minutes)}` : `${hours}h`
}

/** "às 11h24", "à 1h24". */
const atTime = (at: number) => `${new Date(at).getHours() < 2 ? "à" : "às"} ${moment(at)}`

/** "12 segundos", "5 minutos", "2 h 05 min". */
export function lasted(milliseconds: number): string {
  const seconds = Math.max(1, Math.round(milliseconds / 1000))
  if (seconds < 60) return many(seconds, "segundo", "segundos")
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return many(minutes, "minuto", "minutos")
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${two(minutes % 60)} min` : many(minutes / 60, "hora", "horas")
}

const returned = (fall: Happening, now: number | null) => (fall.back ? `e voltou em ${lasted(fall.back - fall.at)}` : fall.ended ? "e foi fechada antes de voltar" : now === null ? "e não voltou" : "e ainda não voltou")

function falls(day: Day): string {
  const all = day.events.filter((one) => one.kind === "fall")
  if (!all.length) return day.now === null ? "Nenhuma conta caiu." : "Nenhuma conta caiu hoje."
  if (all.length === 1) return `${all[0].who} caiu ${atTime(all[0].at)} ${returned(all[0], day.now)}.`
  const out = all.filter((one) => !one.back).length
  return `Houve ${all.length} quedas${out ? `, e ${many(out, "conta não voltou", "contas não voltaram")}` : ", e as contas voltaram"}.`
}

/** A frase do alto da tela: como está tudo agora, ou como foi o dia. `problem` é o aviso de uma plataforma de live. */
export function headline(day: Day, accounts: Pick<AccountView, "id" | "name" | "status" | "open">[], problem: string | null): { title: string; text: string } {
  // Os mesmos baús que aparecem como estrelas na tela.
  const chests = day.events.filter((one) => one.kind === "chest").length
  const text = [falls(day), chests ? `O farm pegou ${many(chests, "baú", "baús")}.` : "", day.now === null ? "" : (problem ?? "")].filter(Boolean).join(" ")
  if (day.now === null) {
    const played = Math.max(0, ...day.lanes.filter((lane) => lane.key.startsWith("account:")).map((lane) => lane.spans.reduce((sum, one) => sum + one.to - one.from, 0)))
    return { title: played < 60_000 ? "Nenhuma conta rodou nesse dia" : `${lasted(played)} de jogo`, text }
  }
  const bad = accounts.filter((one) => one.status === "error")
  const open = accounts.filter((one) => one.open)
  if (bad.length) return { title: bad.length === 1 ? `${bad[0].name} está com problema` : `${bad.length} contas estão com problema`, text }
  if (!open.length) return { title: "Nenhuma conta aberta", text }
  if (open.some((one) => one.status === "loading")) return { title: open.length === 1 ? "Abrindo a conta" : "Abrindo as contas", text }
  if (open.length < accounts.length) return { title: `${open.length} de ${accounts.length} contas rodando`, text }
  const since = open.map((one) => day.lanes.find((lane) => lane.key === `account:${one.id}`)?.spans.at(-1)?.from ?? day.now!)
  const from = Math.max(...since)
  return { title: from === day.start ? "Tudo rodando o dia todo" : `Tudo rodando desde ${moment(from)}`, text }
}

/** Do mais novo para o mais velho. Baús seguidos do mesmo canal e avisos iguais que se repetem ficam numa linha só. */
export function group(events: Happening[]): Row[] {
  const rows: Row[] = []
  for (const one of [...events].sort((a, b) => b.at - a.at)) {
    const last = rows.at(-1)?.events
    if ((one.kind === "chest" || one.kind === "call") && last?.[0].kind === one.kind && last[0].lane === one.lane && last[0].who === one.who) last.push(one)
    else rows.push({ events: [one] })
  }
  return rows
}

/** O texto de uma linha: a parte forte e o resto. */
export function sentence({ events }: Row, now: number | null): { strong: string; text: string } {
  const [one] = events
  const where = SITE[one.lane] ?? ""
  switch (one.kind) {
    case "chest":
      return events.length === 1 ? { strong: "Baú coletado", text: `no canal ${one.who}` } : { strong: `${events.length} baús coletados`, text: `no canal ${one.who}, desde ${clock(events.at(-1)!.at)}` }
    case "fall":
      return { strong: one.who, text: `${WHY[one.why ?? "crash"]} ${returned(one, now)}` }
    case "live":
      return { strong: `${one.who} entrou ao vivo`, text: where }
    case "end":
      return { strong: `${one.who} encerrou a live`, text: where }
    case "call":
      return { strong: `Farm ${one.lane === "kick" ? "da Kick" : "da Twitch"} parado.`, text: events.length === 1 ? one.who : `${one.who} O aviso se repete desde ${clock(events.at(-1)!.at)}.` }
    case "app":
      return { strong: "Zugso Deck aberto", text: one.who === "0" ? "sem nenhuma conta" : `com ${many(Number(one.who), "conta", "contas")}` }
  }
}

/** Separa períodos ao mesmo tempo em linhas, para duas lives juntas não ficarem uma por cima da outra. */
export function stack(spans: Span[]): Span[][] {
  const rows: Span[][] = []
  for (const one of [...spans].sort((a, b) => a.from - b.from)) {
    const free = rows.find((row) => row.at(-1)!.to <= one.from)
    if (free) free.push(one)
    else rows.push([one])
  }
  return rows
}
