import { BaseWindow, type BrowserWindow, screen, type WebContents, WebContentsView } from "electron"
import type { Why } from "../shared/day"
import type { Rect, Status } from "../shared/types"
import { LISTS } from "./lives/partners"
import { accountSession, guardPage, pageOptions } from "./guard"
import { sameSite } from "./links"

type Entry = {
  view: WebContentsView
  status: Status
  error: string | null
  /** Esta carga já falhou: o fim dela não quer dizer que a página abriu. */
  failed: boolean
  /** Parou de responder, mas ainda pode voltar. */
  hung: boolean
  /** As janelas de login que a página abriu. */
  children: Set<BrowserWindow>
  settle?: NodeJS.Timeout
  steady?: NodeJS.Timeout
  tries: number
  timer?: NodeJS.Timeout
  photo: string | null
  photoAt: number | null
  /** Onde a página deve aparecer. `null` é fora da tela. */
  rect: Rect | null
  /** Fora da tela, ela também deixa de ser desenhada. */
  still: boolean
  snapping?: Promise<void>
  /** A pergunta sobre sair está na tela. Uma só por conta, valendo para quem pedir depois. */
  asking?: boolean
  /** A pessoa já disse que quer sair: a próxima saída não pergunta. */
  force?: boolean
  /** Alguém espera a página sair. Recebe se ela saiu. */
  leaving?: (gone: boolean) => void
  /** Para de contar o tempo: a demora agora é da pessoa. */
  waiting?: () => void
}
type Options = { game: string; retry: number[]; settle: number; steady: number; window(): BrowserWindow | undefined; changed(): void; focused(id: string): void; trouble(id: string, text: string): void; /** O jogo pediu confirmação para sair. Diz se a pessoa quer sair mesmo assim. */ mayLeave(id: string): Promise<boolean>; camera(): Promise<boolean>; /** Uma tabela de preços exportada pelo jogo terminou de baixar. */ sheet(file: string): void; /** Uma página nova entra por cima: a camada das perguntas precisa voltar ao topo. */ raise(): void; /** Uma conta caiu, ou voltou. */ fell(id: string, why: Why): void; back(id: string): void; log(text: string): void }

/** O nick de quem entrou. O jogo o guarda em lugares diferentes conforme o login: por Google ou Discord, só junto da sessão. Apenas o nick sai da página. */
const NICK = `(() => {
  try {
    const nick = JSON.parse(localStorage.getItem("sessao") ?? "null")?.nick
    if (typeof nick === "string" && nick) return nick
  } catch {}
  return localStorage.getItem("nick")
})()`

const START = { x: 0, y: 0, width: 1280, height: 720 }
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** As páginas das contas. Nada aqui altera ou clica dentro do jogo. Só duas coisas são lidas: o nick, em `nick`, e a lista pública de streamers, em `partners`. */
export class Views {
  #all = new Map<string, Entry>()
  #full: string | null = null

  constructor(private readonly on: Options) {}

  has = (id: string) => this.#all.has(id)
  state = (id: string) => {
    const entry = this.#all.get(id)
    return { status: entry?.status ?? ("closed" as Status), error: entry?.error ?? null, photo: entry?.photo ?? null, photoAt: entry?.photoAt ?? null }
  }

  open(id: string, muted: boolean) {
    if (this.#all.has(id)) return
    const view = new WebContentsView({ webPreferences: pageOptions(accountSession(id, this.on.game, this.on.camera, this.on.sheet)) })
    view.setBackgroundColor("#191919")
    view.setBounds(START)
    const entry: Entry = { view, status: "loading", error: null, failed: false, hung: false, children: new Set(), tries: 0, photo: null, photoAt: null, rect: null, still: false }
    this.#all.set(id, entry)
    const page = view.webContents
    page.setAudioMuted(muted)
    guardPage(page, this.on.game, this.on.window, (child) => {
      entry.children.add(child)
      child.on("closed", () => entry.children.delete(child))
    })
    // O jogo pede confirmação quando há uma entrada paga em uso. Quem decide é a pessoa.
    page.on("will-prevent-unload", (event) => {
      if (entry.force) return event.preventDefault()
      // A página fica enquanto a pessoa decide. Se ela quiser sair, a saída é refeita.
      entry.waiting?.()
      this.#set(entry, "open", null)
      if (entry.asking) return
      entry.asking = true
      void this.on.mayLeave(id).catch(() => false).then((yes) => {
        entry.asking = false
        if (this.#all.get(id) !== entry) return
        // Enquanto a pergunta estava na tela, alguém pode ter pedido para fechar.
        if (!yes) return entry.leaving?.(false)
        if (entry.leaving) return this.close(id)
        entry.force = true
        this.#load(entry)
      })
    })
    page.on("focus", () => this.on.focused(id))
    page.on("did-navigate", (_event, _url, code) => {
      entry.failed = entry.force = false
      if (code >= 500) this.#fail(id, entry, "O site do jogo está com problema.", "site", `resposta ${code}`)
    })
    page.on("did-fail-load", (_event, code, reason, _url, main) => {
      // -3 é uma carga trocada por outra, não uma falha.
      if (main && code !== -3) this.#fail(id, entry, "Não foi possível abrir o jogo. Confira a internet.", "offline", reason)
    })
    // A página já serve para jogar aqui. Esperar o último anúncio ou imagem deixaria a conta "abrindo" por muito tempo.
    page.on("dom-ready", () => {
      if (entry.failed) return
      clearTimeout(entry.timer)
      entry.hung = false
      this.#set(entry, "open", null)
      // A primeira foto pode pegar o jogo ainda carregando: tira outra logo depois.
      clearTimeout(entry.settle)
      entry.settle = setTimeout(() => void this.snap(id), this.on.settle)
      // Só conta como boa depois de um tempo aberta. Senão, uma página que cai sempre tentaria sem parar.
      clearTimeout(entry.steady)
      entry.steady = setTimeout(() => (entry.tries = 0), this.on.steady)
    })
    page.on("render-process-gone", (_event, { reason }) => {
      if (this.#all.get(id) !== entry) return
      if (entry.hung) {
        entry.hung = false
        return this.#load(entry)
      }
      if (reason !== "clean-exit") this.#fail(id, entry, "A página do jogo fechou sozinha.", "crash", reason, true)
    })
    page.on("unresponsive", () => {
      entry.hung = true
      this.#fail(id, entry, "A página do jogo parou de responder.", "hung", "travada", true)
    })
    page.on("responsive", () => {
      if (!entry.hung) return
      entry.hung = false
      entry.failed = false
      clearTimeout(entry.timer)
      this.#set(entry, "open", null)
    })
    page.on("enter-html-full-screen", () => this.#screen(id))
    page.on("leave-html-full-screen", () => this.#screen(null))
    this.#load(entry)
    this.#apply(id, entry)
  }

  close(id: string) {
    const entry = this.#all.get(id)
    if (!entry) return
    this.#all.delete(id)
    if (this.#full === id) this.#full = null
    for (const timer of [entry.timer, entry.settle, entry.steady]) clearTimeout(timer)
    for (const child of [...entry.children]) child.destroy()
    this.#detach(entry)
    const page = entry.view.webContents
    if (page && !page.isDestroyed()) page.close()
    entry.leaving?.(true)
  }

  /** Fecha a página dando ao jogo a chance de avisar. Devolve `false` se a pessoa preferiu ficar. */
  leave(id: string): Promise<boolean> {
    const entry = this.#all.get(id)
    if (!entry || entry.status !== "open") {
      this.close(id)
      return Promise.resolve(true)
    }
    return new Promise((done) => {
      const page = entry.view.webContents
      // Uma página que não responde não pode impedir o app de fechar.
      const limit = setTimeout(() => this.close(id), 3000)
      const before = entry.leaving
      entry.waiting = () => clearTimeout(limit)
      entry.leaving = (gone) => {
        clearTimeout(limit)
        entry.leaving = entry.waiting = undefined
        before?.(gone)
        done(gone)
      }
      // Já há uma pergunta na tela: a resposta dela vale aqui.
      if (entry.asking) return entry.waiting()
      page.once("destroyed", () => this.close(id))
      page.close({ waitForBeforeUnload: true })
    })
  }

  /** O nick que o jogo guarda no navegador, ou nada. É só uma consulta: nenhum outro dado é lido. */
  nick = (id: string) => this.#look(id, NICK)
  /** Os streamers que o jogo está mostrando na tela agora. */
  partners = (id: string) => this.#look(id, LISTS)

  async #look(id: string, code: string): Promise<unknown> {
    const entry = this.#all.get(id)
    const page = entry?.view.webContents
    if (!page || entry.status !== "open" || !sameSite(page.getURL(), this.on.game)) return undefined
    return Promise.race([page.mainFrame.executeJavaScript(code), wait(2000)]).catch(() => undefined)
  }

  /** Os processos de cada conta, com as janelas que ela abriu. */
  processes(): Map<string, number[]> {
    const of = (page: WebContents) => (page.isDestroyed() || page.isCrashed() ? [] : page.mainFrame.framesInSubtree.map((frame) => frame.osProcessId))
    return new Map([...this.#all].map(([id, entry]) => [id, [entry.view.webContents, ...[...entry.children].map((child) => child.webContents)].flatMap(of)]))
  }

  /** Apaga o login e tudo o que o jogo guardou para esta conta. */
  async erase(id: string) {
    this.close(id)
    const own = accountSession(id, this.on.game, this.on.camera, this.on.sheet)
    await Promise.all([own.clearStorageData(), own.clearCache(), own.clearAuthCache()])
  }

  reload(id: string) {
    const entry = this.#all.get(id)
    if (!entry) return
    clearTimeout(entry.timer)
    entry.tries = 0
    this.#load(entry)
  }

  mute(id: string, on: boolean) {
    this.#all.get(id)?.view.webContents.setAudioMuted(on)
  }

  /** Diz onde cada página aparece e quais param de ser desenhadas. */
  place(id: string, rect: Rect | null, still: boolean) {
    const entry = this.#all.get(id)
    if (!entry) return
    const stopped = still && !entry.still
    entry.rect = rect
    entry.still = still
    if (!still) entry.photo = null
    if (stopped) void this.snap(id)
    else this.#apply(id, entry)
  }

  /** Refaz a foto de uma conta parada. A página só volta a ser desenhada por um instante, sem aparecer. */
  snap(id: string): Promise<void> {
    const entry = this.#all.get(id)
    if (!entry || !entry.still || entry.status !== "open") {
      if (entry) this.#apply(id, entry)
      return Promise.resolve()
    }
    return (entry.snapping ??= this.#photo(id, entry).finally(() => {
      entry.snapping = undefined
      if (this.#all.get(id) === entry) this.#apply(id, entry)
    }))
  }

  async snapAll() {
    for (const id of [...this.#all.keys()]) await this.snap(id)
  }

  async #photo(id: string, entry: Entry) {
    // Saindo da tela, a página some na hora, mesmo que a foto demore.
    if (!entry.rect) entry.view.setVisible(false)
    const shown = this.#attached(entry) && entry.view.getVisible()
    const booth = shown ? undefined : this.#booth(entry)
    try {
      for (const end = Date.now() + 3000; Date.now() < end; ) {
        if (booth) await wait(150)
        if (!entry.still || this.#all.get(id) !== entry) return
        // Nos primeiros instantes a página ainda não tem imagem, e o pedido falha.
        const image = await Promise.race([entry.view.webContents.capturePage(undefined, { stayHidden: true }), wait(1500).then(() => undefined)]).catch(() => undefined)
        if (!image || image.isEmpty()) {
          await wait(100)
          continue
        }
        if (!entry.still || this.#all.get(id) !== entry) return
        const { width } = image.getSize()
        entry.photo = `data:image/jpeg;base64,${(width > 1280 ? image.resize({ width: 1280 }) : image).toJPEG(72).toString("base64")}`
        entry.photoAt = Date.now()
        return this.on.changed()
      }
      this.on.log(`conta ${id.slice(0, 4)}: a foto não saiu`)
    } finally {
      if (booth && !booth.isDestroyed()) {
        if (booth.contentView.children.includes(entry.view)) booth.contentView.removeChildView(entry.view)
        booth.destroy()
      }
    }
  }

  /** O navegador só tem imagem de uma página que apareceu inteira. Esta janela existe só durante a foto, fora de todos os monitores. */
  #booth(entry: Entry): BaseWindow {
    const { width, height } = entry.view.getBounds()
    const size = width > 100 && height > 100 ? { width, height } : { width: START.width, height: START.height }
    const beyond = Math.max(...screen.getAllDisplays().map(({ bounds }) => bounds.x + bounds.width)) + 200
    const booth = new BaseWindow({ ...size, x: beyond, y: 0, type: "toolbar", frame: false, show: false, skipTaskbar: true, focusable: false, hasShadow: false, resizable: false, opacity: 0 })
    booth.setIgnoreMouseEvents(true)
    this.#detach(entry)
    entry.view.setBounds({ x: 0, y: 0, ...size })
    entry.view.setVisible(true)
    booth.contentView.addChildView(entry.view)
    booth.showInactive()
    return booth
  }

  #screen(id: string | null) {
    this.#full = id
    for (const [one, entry] of this.#all) this.#apply(one, entry)
  }

  #load(entry: Entry) {
    entry.failed = false
    this.#set(entry, "loading", null)
    const page = entry.view.webContents
    // Travada, ela não atende a um recarregar: derruba, e o aviso da queda chama esta carga de novo.
    if (entry.hung) return page.forcefullyCrashRenderer()
    if (!page.isCrashed() && sameSite(page.getURL(), this.on.game)) page.reload()
    else page.loadURL(this.on.game).catch(() => {})
  }

  #fail(id: string, entry: Entry, text: string, why: Why, reason: string, crash = false) {
    if (entry.status === "error" && !crash) return
    entry.failed = true
    entry.photo = null
    this.on.fell(id, why)
    clearTimeout(entry.steady)
    if (this.#full === id) this.#screen(null)
    this.on.log(`conta ${id.slice(0, 4)}: ${text} (${reason}), tentativa ${entry.tries + 1}`)
    this.#set(entry, "error", text)
    // Uma queda rápida da internet se resolve na primeira nova tentativa, sem incomodar.
    if (crash || entry.tries === 1) this.on.trouble(id, text)
    clearTimeout(entry.timer)
    // Passada a última espera, continua tentando nela: um jogo parado não pode depender de um clique.
    const pause = this.on.retry[Math.min(entry.tries++, this.on.retry.length - 1)]
    entry.timer = setTimeout(() => {
      if (this.#all.get(id) !== entry) return
      this.#load(entry)
    }, pause)
  }

  #set(entry: Entry, status: Status, error: string | null) {
    entry.status = status
    entry.error = error
    if (status === "open") for (const [id, one] of this.#all) if (one === entry) this.on.back(id)
    for (const [id, one] of this.#all) if (one === entry) entry.still && status === "open" && !entry.photo ? void this.snap(id) : this.#apply(id, entry)
    this.on.changed()
  }

  #apply(id: string, entry: Entry) {
    if (entry.snapping) return
    const window = this.on.window()
    if (!window || window.isDestroyed()) return
    if (this.#full) {
      const [width, height] = window.getContentSize()
      if (this.#full !== id) return this.#detach(entry)
      entry.view.setBounds({ x: 0, y: 0, width, height })
      entry.view.setVisible(true)
      return this.#attach(entry)
    }
    if (entry.rect && !entry.still && entry.status !== "error") {
      entry.view.setBounds(entry.rect)
      entry.view.setVisible(true)
      return this.#attach(entry)
    }
    // Carregando, a página fica na janela sem aparecer. Depois disso, parada é fora dela: não gasta nada para desenhar.
    if (entry.still && entry.status !== "loading") return this.#detach(entry)
    entry.view.setVisible(false)
    this.#attach(entry)
  }

  #attached = (entry: Entry) => !!this.on.window()?.contentView.children.includes(entry.view)
  #attach(entry: Entry) {
    if (this.#attached(entry)) return
    this.on.window()?.contentView.addChildView(entry.view)
    this.on.raise()
  }
  #detach(entry: Entry) {
    if (this.#attached(entry)) this.on.window()?.contentView.removeChildView(entry.view)
  }
}
