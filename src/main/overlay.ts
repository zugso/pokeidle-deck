import { type BrowserWindow, type WebContents, webContents, WebContentsView } from "electron"
import type { Question, Sheet } from "../shared/types"

type Options = { preload: string; window(): BrowserWindow | undefined; load(view: WebContentsView): Promise<void> }

/** Menus e perguntas com o visual do app. Ficam numa camada transparente por cima de tudo, até das páginas do jogo. */
export class Overlay {
  #view?: WebContentsView
  #ready?: Promise<void>
  #sheet: Sheet | null = null
  #answer?: (value: string | null) => void
  #id = 0
  /** Quem tinha o teclado antes. */
  #before?: WebContents

  constructor(private readonly on: Options) {}

  get contents() {
    return this.#view?.webContents
  }

  get sheet() {
    return this.#sheet
  }

  /** Espera a escolha: o nome do item, ou `null` se a pessoa desistiu. Uma nova folha fecha a anterior. */
  async open(sheet: Sheet): Promise<string | null> {
    const window = this.on.window()
    if (!window) return null
    this.answer(null)
    this.#sheet = sheet
    const id = ++this.#id
    const view = (this.#view ??= this.#make())
    try {
      await this.#ready
    } catch (error) {
      // Sem a camada, a próxima pergunta tenta montá-la de novo.
      if (this.#view === view) this.#view = undefined
      if (this.#sheet === sheet) this.#sheet = null
      throw error
    }
    if (this.#sheet !== sheet || this.on.window() !== window) return null
    return new Promise((done) => {
      this.#answer = done
      const focused = webContents.getFocusedWebContents()
      this.#before = focused && focused !== view.webContents ? focused : undefined
      this.fit()
      this.raise()
      view.webContents.send("sheet", { ...sheet, id })
      view.webContents.focus()
    })
  }

  /** Uma pergunta de sim ou não. Desistir vale como não. */
  async ask(question: Omit<Question, "type">): Promise<boolean> {
    return (await this.open({ type: "question", ...question })) === "yes"
  }

  /** Volta para cima das páginas do jogo. */
  raise() {
    if (this.#answer && this.#view) this.on.window()?.contentView.addChildView(this.#view)
  }

  /** A escolha vinda da camada. Um clique que era de outra pergunta não vale. */
  reply(id: unknown, value: unknown) {
    if (id === this.#id) this.answer(typeof value === "string" ? value : null)
  }

  answer(value: string | null) {
    const done = this.#answer
    this.#answer = undefined
    this.#sheet = null
    const window = this.on.window()
    if (this.#view && window?.contentView.children.includes(this.#view)) {
      window.contentView.removeChildView(this.#view)
      const back = this.#before && !this.#before.isDestroyed() ? this.#before : window.webContents
      back.focus()
    }
    done?.(value)
  }

  fit() {
    const window = this.on.window()
    if (!window || !this.#view) return
    const [width, height] = window.getContentSize()
    this.#view.setBounds({ x: 0, y: 0, width, height })
  }

  #make() {
    const view = new WebContentsView({ webPreferences: { preload: this.on.preload, sandbox: true, contextIsolation: true, spellcheck: false } })
    view.setBackgroundColor("#00000000")
    view.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
    view.webContents.on("will-navigate", (event) => event.preventDefault())
    view.webContents.on("render-process-gone", () => {
      this.answer(null)
      this.#view = undefined
    })
    this.#ready = this.on.load(view)
    return view
  }
}
