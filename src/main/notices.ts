const PAUSE = 10 * 60_000

/** No máximo um aviso por conta a cada dez minutos. */
export class Notices {
  #last = new Map<string, number>()

  allow(key: string, now: number): boolean {
    const last = this.#last.get(key)
    if (last !== undefined && now - last < PAUSE) return false
    this.#last.set(key, now)
    return true
  }
}
