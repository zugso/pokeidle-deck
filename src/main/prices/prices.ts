import { createHash } from "node:crypto"
import type { Asked, PricesState, Quote, Sale, Species } from "../../shared/types"
import { answer, ENOUGH, type Model, similar } from "./model"
import { pack, readSheet, unpack } from "./sheet"

export type Learned = Omit<Model, "sales">
type Options = { save(data: unknown): void; /** O que já foi aprendido fica num arquivo à parte, lido só quando alguém pede um preço. */ load(): unknown; keep(data: unknown): void; train(sales: Sale[]): Promise<Learned>; changed(): void; log(text: string): void }

/** Mais que isso, o treino pesaria no computador. As mais novas valem mais. */
const MOST = 10_000
const SIMILAR = 5

/** As vendas que a pessoa importou e o preço que elas sugerem. Nada é pedido ao jogo: só entra o que ela exportou. */
export class Prices {
  /** Da mais velha para a mais nova. */
  #sales: Sale[] = []
  #model: Model | null = null
  #hit: number | null = null
  #work: Promise<void> | null = null
  #failed = false

  constructor(saved: unknown, private readonly on: Options) {
    const from = (saved ?? {}) as { sales?: unknown; hit?: unknown }
    if (Array.isArray(from.sales)) this.#sales = from.sales.map(unpack).filter((one) => one !== null).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    if (typeof from.hit === "number" && from.hit >= 0 && from.hit <= 1) this.#hit = from.hit
  }

  state(): PricesState {
    const count = this.#sales.length
    const step = !count ? "empty" : this.#work ? "learning" : count < ENOUGH ? "few" : this.#failed ? "failed" : "ready"
    return { step, sales: count, enough: ENOUGH, from: this.#sales[0]?.at ?? null, to: this.#sales.at(-1)?.at ?? null, hit: this.#hit }
  }

  /** Se o app fechou no meio de um treino, ele recomeça. */
  start() {
    if (this.#sales.length >= ENOUGH && this.#hit === null) this.#learn()
  }

  /** Junta as planilhas às vendas que já estavam aqui. Devolve quantas são novas. */
  add(texts: string[]): number {
    const sheets = texts.map((text) => readSheet(text).sales)
    const known = new Map(this.#sales.map((one) => [pack(one), one]))
    const before = known.size
    // O jogo põe a mais nova em cima.
    for (const sales of sheets) for (const one of sales.toReversed()) known.set(pack(one), known.get(pack(one)) ?? one)
    const fresh = known.size - before
    if (!fresh) return 0
    this.#sales = [...known.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(-MOST)
    this.#hit = null
    this.#store()
    this.#learn()
    return fresh
  }

  species(): Species {
    const range = (pick: (one: Sale) => number): [number, number] => this.#sales.length ? this.#sales.reduce(([low, high], one) => [Math.min(low, pick(one)), Math.max(high, pick(one))], [Infinity, -Infinity]) : [0, 0]
    return { names: [...new Set(this.#sales.map((one) => one.name))].sort((a, b) => a.localeCompare(b)), ranges: { level: range((one) => one.level), nota: range((one) => one.nota), iv: range((one) => one.iv), quality: range((one) => one.quality) } }
  }

  quote(asked: unknown): Quote | null {
    const one = parse(asked)
    if (!one || this.#work || this.#sales.length < ENOUGH || this.#failed) return null
    const model = (this.#model ??= this.#read())
    if (!model) {
      this.#learn()
      return null
    }
    const same = this.#sales.filter((sale) => sale.name === one.name && sale.shiny === one.shiny).length
    return { ...answer(model, one), same, similar: similar(model, one, SIMILAR) }
  }

  /** Espera o treino acabar. */
  async done() {
    while (this.#work) await this.#work
  }

  #learn() {
    this.#model = null
    this.#failed = false
    // Uma planilha que chega no meio do treino entra no próximo.
    if (this.#work || this.#sales.length < ENOUGH) return this.on.changed()
    const sales = this.#sales
    this.#work = this.on
      .train(sales)
      .then((learned) => {
        if (sales !== this.#sales) return
        this.#model = { ...learned, sales }
        this.on.keep({ of: mark(sales), ...learned })
        this.#hit = learned.hit
        this.#store()
      })
      .catch((error: Error) => {
        this.#failed = true
        this.on.log(`preços: ${error.message}`)
      })
      .finally(() => {
        this.#work = null
        if (sales !== this.#sales) this.#learn()
        else this.on.changed()
      })
    this.on.changed()
  }

  #read(): Model | null {
    const from = this.on.load() as (Learned & { of?: string }) | undefined
    return from?.of === mark(this.#sales) ? { ...from, sales: this.#sales } : null
  }

  #store() {
    this.on.save({ hit: this.#hit, sales: this.#sales.map(pack) })
  }
}

/** O que foi aprendido só vale para as mesmas vendas e para a mesma conta. */
const mark = (sales: Sale[]) => createHash("sha256").update(`1\n${sales.map(pack).join("\n")}`).digest("hex")

function parse(value: unknown): Asked | null {
  const one = (value ?? {}) as Partial<Asked>
  const number = (given: unknown) => typeof given === "number" && Number.isFinite(given) && given > 0 && given < 1e6
  return typeof one.name === "string" && one.name.length <= 60 && typeof one.shiny === "boolean" && [one.level, one.nota, one.iv, one.power, one.quality].every(number) ? (one as Asked) : null
}
