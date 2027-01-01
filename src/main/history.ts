import type { Day, Happening, Lane, Span, Why } from "../shared/day"

const KEEP = 30
/** Um intervalo menor que este ainda é o mesmo período: o app marca presença a cada 30 segundos. */
const JOIN = 150_000
/** Só o tempo que passa não precisa ir ao disco a toda hora. */
const PAUSE = 300_000
const KINDS = new Set(["chest", "fall", "live", "end", "call", "app", "redeem"])
const midnight = (now: number, back = 0) => {
  const at = new Date(now)
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() - back).getTime()
}
const list = (value: unknown): any[] => (Array.isArray(value) ? value.filter((one) => one && typeof one === "object") : [])
type Stored = Span & { lane: string }

/** O que rodou e o que aconteceu, por 30 dias, só neste computador. */
export class History {
  #spans: Stored[] = []
  #events: Happening[] = []
  #names: Record<string, string> = {}
  /** Algo aconteceu, ou só passou tempo. */
  #dirty = false
  #later = false
  #saved = 0

  constructor(saved: unknown, private readonly save: (data: unknown) => void) {
    const from = (saved ?? {}) as Record<string, unknown>
    const time = (value: unknown) => typeof value === "number" && Number.isFinite(value)
    this.#spans = list(from.spans).filter((one) => typeof one.lane === "string" && typeof one.label === "string" && time(one.from) && time(one.to) && one.to >= one.from)
    this.#events = list(from.events).filter((one) => typeof one.lane === "string" && typeof one.who === "string" && KINDS.has(one.kind) && time(one.at))
    for (const [lane, name] of Object.entries((from.names ?? {}) as object)) if (typeof name === "string") this.#names[lane] = name
    // Uma queda sem fim é de quando o app ou o computador desligou: ela terminou ali.
    const last = Math.max(0, ...this.#spans.map((one) => one.to), ...this.#events.map((one) => one.at))
    for (const one of this.#events) if (one.kind === "fall" && !one.back && !one.ended) one.ended = last
  }

  /** Marca que a faixa está rodando agora. Sem novas marcas, o período termina na última. */
  touch(lane: string, label: string, name: string, now: number) {
    this.#names[lane] = name
    this.#later = true
    const last = this.#spans.findLast((one) => one.lane === lane && one.label === label)
    if (last && now >= last.to && now - last.to <= JOIN) last.to = now
    else this.#spans.push({ lane, label, from: now, to: now })
    this.#prune(now)
  }

  note(event: Happening) {
    this.#dirty = true
    this.#events.push(event)
    this.#prune(event.at)
  }

  /** Uma queda dura até a conta voltar. As novas tentativas que falham são a mesma queda. */
  fell(lane: string, who: string, why: Why, now: number) {
    if (!this.#out(lane)) this.note({ at: now, lane, kind: "fall", who, why })
  }

  back(lane: string, now: number) {
    const fall = this.#out(lane)
    if (!fall) return
    fall.back = now
    this.#dirty = true
  }

  /** A conta foi fechada no meio de uma queda. */
  ended(lane: string, now: number) {
    const fall = this.#out(lane)
    if (!fall) return
    fall.ended = now
    this.#dirty = true
  }

  /** Fica só com estas contas. Uma conta removida não deixa rastro no Dashboard. */
  only(ids: string[]) {
    const gone = (lane: string) => lane.startsWith("account:") && !ids.includes(lane.slice(8))
    if (![...this.#spans, ...this.#events].some((one) => gone(one.lane))) return
    this.#spans = this.#spans.filter((one) => !gone(one.lane))
    this.#events = this.#events.filter((one) => !gone(one.lane))
    for (const lane of Object.keys(this.#names)) if (gone(lane)) delete this.#names[lane]
    this.#dirty = true
  }

  day(back: number, now: number): Omit<Day, "gains"> {
    const [start, end] = [midnight(now, back), midnight(now, back - 1)]
    const lanes = new Map<string, Lane>()
    for (const { lane, label, from, to } of this.#spans) {
      if (to < start || from >= end) continue
      const one = lanes.get(lane) ?? { key: lane, name: this.#names[lane] ?? "", spans: [] }
      one.spans.push({ label, from: Math.max(from, start), to: Math.min(to, end) })
      lanes.set(lane, one)
    }
    const first = Math.min(now, ...this.#spans.map((one) => one.from), ...this.#events.map((one) => one.at))
    return {
      start,
      end,
      now: back === 0 ? now : null,
      oldest: Math.max(0, Math.round((midnight(now) - midnight(first)) / 86_400_000)),
      lanes: [...lanes.values()],
      events: this.#events.filter((one) => one.at >= start && one.at < end).map((one) => ({ ...one })),
    }
  }

  /** Grava se algo mudou. Com a hora, o tempo que só passou espera 5 minutos. */
  flush(now?: number) {
    if (!this.#dirty && !(this.#later && (now === undefined || now - this.#saved >= PAUSE))) return
    this.#dirty = this.#later = false
    this.#saved = now ?? this.#saved
    this.save({ spans: this.#spans, events: this.#events, names: this.#names })
  }

  /** A última queda da faixa, se ela ainda não voltou. */
  #out(lane: string): Happening | undefined {
    const last = this.#events.findLast((one) => one.kind === "fall" && one.lane === lane)
    return last?.back || last?.ended ? undefined : last
  }

  #prune(now: number) {
    const oldest = midnight(now, KEEP - 1)
    if ((this.#spans[0]?.to ?? now) < oldest) this.#spans = this.#spans.filter((one) => one.to >= oldest)
    if ((this.#events[0]?.at ?? now) < oldest) this.#events = this.#events.filter((one) => one.at >= oldest)
  }
}
