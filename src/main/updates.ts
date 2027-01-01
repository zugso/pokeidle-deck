import { createHash } from "node:crypto"
import { createWriteStream, mkdirSync, rmSync } from "node:fs"
import path from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { isNewer, readRelease, type Release, type Update } from "../shared/updates"
import { readSafe, writeSafe } from "./store"

/** É um arquivo de menos de 1 KB, fora do limite de pedidos do GitHub. */
const EVERY = 2 * 60_000
const AGAIN = 30_000
const LIMIT = 30_000

type Options = {
  version: string
  directory: string
  /** As publicações no GitHub. */
  base: string
  fetch: (url: string, init?: RequestInit) => Promise<Response>
  /** Fecha as contas e abre o instalador. Devolve `false` se a pessoa preferiu ficar no jogo. */
  install(file: string): Promise<boolean>
  emit(state: Update): void
  log(text: string): void
  /** Só nos testes. */
  every?: number
}

/** Procura, baixa e instala versões novas. Nada é baixado nem instalado sem um clique. */
export class Updates {
  state: Update
  #release: Release | null = null
  #work?: AbortController
  #looking = false
  #timer?: NodeJS.Timeout
  #looked = 0
  /** O último problema anotado: a busca roda a cada 2 minutos, e o mesmo erro só entra uma vez no registro. */
  #trouble = ""

  constructor(private readonly on: Options) {
    mkdirSync(on.directory, { recursive: true })
    this.state = { version: on.version, step: "idle" }
    const done = readRelease(readSafe(this.#path("instalando.json")))
    if (done?.version === on.version) this.state.updated = { version: done.version, notes: done.notes }
  }

  start() {
    void this.look()
    this.#timer = setInterval(() => void this.check(), this.on.every ?? EVERY)
    // Logo depois de atualizar, o instalador ainda está aberto e não pode ser apagado.
    setTimeout(() => !this.#occupied() && this.#clean(), 60_000)
  }

  stop() {
    clearInterval(this.#timer)
    if (this.state.step === "downloading") this.#work?.abort()
  }

  /** A pessoa olhou para a janela: procura na hora, no máximo uma vez a cada 30 segundos. */
  async look(now = Date.now()): Promise<void> {
    if (now - this.#looked < AGAIN) return
    this.#looked = now
    await this.check()
  }

  /** Sozinha, a busca só muda a tela se achar algo. `asked` é um clique da pessoa. */
  async check(asked = false): Promise<void> {
    if (this.#looking || this.#occupied()) return
    const before = this.state.step
    this.#looking = true
    if (asked) this.#set({ step: "checking" })
    try {
      const answer = await this.on.fetch(`${this.on.base}/latest/download/versao.json`, { signal: AbortSignal.timeout(LIMIT), cache: "no-store" })
      if (!answer.ok) throw new Error(`resposta ${answer.status}`)
      const release = readRelease(await answer.json())
      if (!release) throw new Error("publicação incompleta")
      this.#trouble = ""
      if (this.#occupied()) return
      this.#release = isNewer(release.version, this.on.version) ? release : null
      this.#set(this.#release ? { step: "available", next: { version: release.version, notes: release.notes, size: release.size } } : { step: "current", next: undefined })
    } catch (error) {
      const { message } = error as Error
      if (message !== this.#trouble) this.on.log(`atualização: ${(this.#trouble = message)}`)
      if (!asked) return
      this.#set({ step: before })
      throw new Error("Não foi possível procurar atualizações. Confira a internet.")
    } finally {
      this.#looking = false
    }
  }

  async update(): Promise<void> {
    const release = this.#release
    if (!release || !["available", "failed"].includes(this.state.step)) return
    const work = (this.#work = new AbortController())
    this.#set({ step: "downloading", progress: 0 })
    try {
      const file = await this.#download(release, work.signal)
      this.#set({ step: "installing", progress: undefined })
      writeSafe(this.#path("instalando.json"), release)
      if (await this.on.install(file)) return
      this.#forget()
      this.#clean()
      this.#set({ step: "available" })
    } catch (error) {
      this.#forget()
      this.#clean()
      if (work.signal.aborted) return this.#set({ step: "available", progress: undefined })
      this.on.log(`atualização não instalada: ${(error as Error).message}`)
      this.#set({ step: "failed", progress: undefined })
    }
  }

  cancel() {
    if (this.state.step === "downloading") this.#work?.abort()
  }

  /** A pessoa já viu o que mudou. */
  seen() {
    this.#forget()
    this.#set({ updated: undefined })
  }

  #path = (name: string) => path.join(this.on.directory, name)
  #occupied = () => this.state.step === "downloading" || this.state.step === "installing"

  #set(change: Partial<Update>) {
    this.state = { ...this.state, ...change }
    this.on.emit(this.state)
  }

  #forget() {
    for (const name of ["instalando.json", "instalando.json.copia"]) rmSync(this.#path(name), { force: true })
  }

  #clean() {
    try {
      rmSync(this.#path("baixado"), { recursive: true, force: true })
    } catch {}
  }

  async #download(release: Release, signal: AbortSignal): Promise<string> {
    this.#clean()
    mkdirSync(this.#path("baixado"))
    const file = this.#path(path.join("baixado", release.file))
    const answer = await this.on.fetch(`${this.on.base}/download/v${release.version}/${release.file}`, { signal })
    if (!answer.ok || !answer.body) throw new Error(`resposta ${answer.status}`)
    const hash = createHash("sha256")
    let read = 0
    const count = async function* (this: Updates, source: AsyncIterable<Uint8Array>) {
      for await (const part of source) {
        hash.update(part)
        read += part.length
        if (read > release.size) throw new Error("arquivo maior que o publicado")
        const progress = Math.floor((read / release.size) * 100)
        if (progress !== this.state.progress) this.#set({ progress })
        yield part
      }
    }
    await pipeline(Readable.fromWeb(answer.body as never), count.bind(this), createWriteStream(file), { signal })
    // Só abre o arquivo que foi publicado, inteiro e sem troca.
    if (read !== release.size || hash.digest("hex") !== release.sha256) throw new Error("o arquivo baixado não confere com o publicado")
    return file
  }
}
