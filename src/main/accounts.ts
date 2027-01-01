import { randomBytes } from "node:crypto"
import type { Account, Layout, Saved } from "../shared/types"

const MOST = 4
/** O identificador vira nome de pasta: só letras e números. */
const ID = /^[a-z0-9]{8,32}$/
const tidy = (name: unknown) => (typeof name === "string" ? name.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, 40).trim() : "")

/** As contas, a ordem delas e quem aparece em cada espaço da grade. */
export class Accounts {
  #accounts: Account[] = []
  #layout: Layout = 1
  #slots: (string | null)[] = [null, null, null, null]
  #active = 0

  constructor(saved: unknown, private readonly save: (state: Saved) => void) {
    const from = (saved ?? {}) as Partial<Record<keyof Saved, unknown>>
    for (const one of Array.isArray(from.accounts) ? from.accounts : []) {
      if (this.#accounts.length === MOST || typeof one?.id !== "string" || !ID.test(one.id) || this.#accounts.some((other) => other.id === one.id)) continue
      this.#accounts.push({ id: one.id, name: tidy(one.name) || this.#free(), auto: typeof one.auto === "boolean" ? one.auto : /^(Conta \d+)?$/.test(tidy(one.name)), open: one.open !== false, muted: one.muted === true, frozen: one.frozen === true })
    }
    if (from.layout === 2 || from.layout === 4) this.#layout = from.layout
    if (Array.isArray(from.slots)) {
      from.slots.slice(0, MOST).forEach((id, i) => {
        if (this.#accounts.some((one) => one.id === id) && !this.#slots.includes(id)) this.#slots[i] = id
      })
    }
    if (Number.isInteger(from.active) && (from.active as number) >= 0 && (from.active as number) < this.#layout) this.#active = from.active as number
    this.#fill()
  }

  state(): Saved {
    return structuredClone({ accounts: this.#accounts, layout: this.#layout, slots: this.#slots, active: this.#active })
  }

  visible(): string[] {
    return this.#slots.slice(0, this.#layout).filter((id) => id !== null)
  }

  add(name: string): Account {
    if (this.#accounts.length >= MOST) throw new Error(`O PokeIdle permite até ${MOST} contas por pessoa.`)
    const account: Account = { id: randomBytes(8).toString("hex"), name: tidy(name) || this.#free(), auto: !tidy(name), open: true, muted: false, frozen: false }
    this.#accounts.push(account)
    const empty = this.#slots.slice(0, this.#layout).indexOf(null)
    if (empty >= 0) this.#active = empty
    this.#put(account.id)
    this.#done()
    return { ...account }
  }

  /** Sem nome, volta ao automático: o nick do jogo entra de novo na próxima leitura. */
  rename(id: string, name: string) {
    const account = this.#get(id)
    const clean = tidy(name)
    if (clean === account.name) return
    account.name = ""
    account.name = clean || this.#free()
    account.auto = !clean
    this.#done()
  }

  /** Põe o nick do jogo como nome, se a pessoa não escolheu outro. Diz se mudou. */
  nick(id: string, nick: unknown): boolean {
    const account = this.#accounts.find((one) => one.id === id)
    const clean = tidy(nick)
    if (!account?.auto || !clean || account.name === clean) return false
    account.name = clean
    this.#done()
    return true
  }

  move(id: string, step: -1 | 1) {
    this.place(id, this.#accounts.indexOf(this.#get(id)) + step)
  }

  place(id: string, to: number) {
    const from = this.#accounts.indexOf(this.#get(id))
    const at = Math.max(0, Math.min(this.#accounts.length - 1, to))
    if (!Number.isInteger(at) || at === from) return
    this.#accounts.splice(at, 0, ...this.#accounts.splice(from, 1))
    this.#done()
  }

  patch(id: string, change: Partial<Pick<Account, "open" | "muted" | "frozen">>) {
    Object.assign(this.#get(id), change)
    this.#done()
  }

  remove(id: string) {
    this.#accounts.splice(this.#accounts.indexOf(this.#get(id)), 1)
    this.#slots = this.#slots.map((one) => (one === id ? null : one))
    this.#fill()
    this.#done()
  }

  /** Mostra a conta no espaço ativo. Se ela já aparece, só passa a ser a ativa. */
  show(id: string) {
    this.#get(id)
    const at = this.#slots.slice(0, this.#layout).indexOf(id)
    if (at >= 0) this.#active = at
    else this.#put(id)
    this.#done()
  }

  activate(slot: number) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.#layout || slot === this.#active) return
    this.#active = slot
    this.#done()
  }

  setLayout(layout: Layout) {
    if (layout !== 1 && layout !== 2 && layout !== 4) return
    if (this.#active >= layout) {
      const last = layout - 1
      ;[this.#slots[last], this.#slots[this.#active]] = [this.#slots[this.#active], this.#slots[last]]
      this.#active = last
    }
    this.#layout = layout
    this.#fill()
    this.#done()
  }

  #get(id: string): Account {
    const account = this.#accounts.find((one) => one.id === id)
    if (!account) throw new Error("Essa conta não existe mais.")
    return account
  }

  #free(): string {
    for (let n = 1; ; n++) if (!this.#accounts.some((one) => one.name === `Conta ${n}`)) return `Conta ${n}`
  }

  #put(id: string) {
    this.#slots = this.#slots.map((one) => (one === id ? null : one))
    this.#slots[this.#active] = id
  }

  /** Espaço vazio à vista recebe uma conta que estava fora. */
  #fill() {
    for (let i = 0; i < this.#layout; i++) {
      if (this.#slots[i] !== null) continue
      const shown = this.visible()
      const out = this.#accounts.find((one) => !shown.includes(one.id))
      if (!out) return
      this.#slots = this.#slots.map((one) => (one === out.id ? null : one))
      this.#slots[i] = out.id
    }
  }

  #done() {
    this.save(this.state())
  }
}
