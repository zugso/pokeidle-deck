import { BrowserWindow, type Session, session, shell, type WebContents, WebContentsView } from "electron"
import type { Exchange, Farm, Lives as View, Pack, Platform, Rect } from "../../shared/types"
import { isWeb } from "../links"
import { pick } from "./bonus"
import { look } from "./look"
import type { Partner, Partners } from "./partners"
import { redeem, type Redeemed } from "./redeem"
import { channelName, channelNames, choose, readPoints } from "./rules"
import type { Reading, Site } from "./sites"
import type { Totals } from "./totals"

export const PLATFORMS = ["twitch", "kick"] as const
const LONGEST = 100
/** As recompensas mudam pouco. */
const PACKS = 30 * 60_000
const PROFILE = 24 * 3_600_000
/** Só fotos dos próprios sites aparecem na interface. */
const PHOTO = /^https:\/\/(files\.kick\.com|static-cdn\.jtvnw\.net)\//
const FRAME = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,90000}$/
const EXCHANGE: Exchange = { on: false, kind: "xp", keep: 0, hours: 10 }
const SIZE = { x: 0, y: 0, width: 1280, height: 720 }
const PAGE = { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false, focusOnNavigation: false, autoplayPolicy: "no-user-gesture-required" } as const

/** Tempos em milissegundos. Nos testes, são mais curtos. */
export const TIMES = { tick: 10_000, live: 60_000, stall: 60_000, steady: 60_000, noPoints: 120_000, rest: 900_000, claim: 90_000, settle: 12_000, lower: 300_000, blocked: 45_000, human: 1_800_000, frame: 45_000, /** Depois de um resgate que falhou. */ again: 3_600_000, /** Até o saldo novo aparecer. */ settle2: 45_000 }
/** Falhas seguidas até a troca se desligar: o site pode ter mudado. */
const GIVE_UP = 3

type Channel = { name: string; /** A pessoa pôs na lista. Os outros vêm do jogo, e saem quando saem de lá. */ own: boolean; title: string; photo: string | null; packs: Pack[] | null; packsAt: number; /** Até quando não tentar outro resgate aqui. */ redeemAt: number; /** A última vez que o app pediu o nome e a foto. */ profileAt: number; live: boolean | null; topic: string | null; viewers: number | null; restUntil: number; fails: number; error: string | null; points: number | null; readAt: number | null; /** Consultas seguidas sem resposta. */ doubts: number }
type Page = {
  platform: Platform
  name: string
  view: WebContentsView
  /** Última vez em que o vídeo andou, e desde quando anda sem parar. */
  movedAt: number
  since: number | null
  time: number
  tickAt: number
  height: number | null
  claimedAt: number | null
  preferredAt: number | null
  loweredAt: number | null
  low: number | null
  /** O saldo lido por esta página. Só o que sobe enquanto ela assiste conta como ganho. */
  points: number | null
  /** Um saldo novo que ainda precisa se repetir: o começo, ou uma queda. */
  candidate: number | null
  pointsAt: number
  /** O que esta página rendeu: desde quando, e quantos pontos. */
  startedAt: number | null
  gained: number
  frame: string | null
  frameAt: number
  /** Desde quando o site pede login ou verificação. */
  blockedAt: number | null
}
type Options = {
  sites: Record<Platform, Site>
  /** Os streamers que o app já conhece, para antes de o jogo mostrar a lista. */
  seed: Record<Platform, string[]>
  /** Se as listas seguem os streamers do jogo. */
  follow(): boolean
  times: typeof TIMES
  totals: Totals
  window(): BrowserWindow | undefined
  save(data: unknown): void
  changed(): void
  warn(platform: Platform, text: string): void
  /** Um baú coletado, ou um canal da lista que entrou ao vivo ou saiu. `own`: foi a pessoa que pôs o canal na lista. */
  note(kind: "chest" | "live" | "end", platform: Platform, channel: string, own: boolean): void
  /** Pontos viraram bônus. */
  redeemed(platform: Platform, channel: string, what: string): void
  log(text: string): void
}

/** Poucos pedidos por vez, para uma lista grande não virar uma rajada. */
async function each<T>(list: T[], run: (one: T) => Promise<void>, together = 4) {
  const left = [...list]
  await Promise.all(Array.from({ length: together }, async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await run(one)
  }))
}

const wait = (ms: number) => new Promise<undefined>((done) => setTimeout(done, ms))

/** Assiste às lives escolhidas em páginas fora da janela: o vídeo toca de verdade, mudo e na menor qualidade. */
export class Lives {
  #paused = false
  #channels: Record<Platform, Channel[]> = { twitch: [], kick: [] }
  #signed: Record<Platform, boolean> = { twitch: false, kick: false }
  #problem: Record<Platform, string | null> = { twitch: null, kick: null }
  #most: Record<Platform, number> = { twitch: 2, kick: 2 }
  #exchange = { ...EXCHANGE }
  #spent = { day: "", hours: 0 }
  /** A página que está resgatando. Uma por vez. */
  #redeeming: Page | null = null
  #refusals = 0
  #refused: string | null = null
  #partners: Record<Platform, Partner[]> = { twitch: [], kick: [] }
  /** A lista já veio do jogo alguma vez. */
  #synced: Record<Platform, boolean> = { twitch: false, kick: false }
  /** Streamers que a pessoa tirou da lista: não voltam sozinhos. */
  #gone: Record<Platform, string[]> = { twitch: [], kick: [] }
  /** A pessoa ligou o farm sem conta: ele liga quando o login der certo. */
  #eager = false
  /** Quem está na vez. Uma live que começa depois entra na fila, não no lugar de outra. */
  #now: Record<Platform, string[]> = { twitch: [], kick: [] }
  #pages = new Map<string, Page>()
  #shown: { platform: Platform; name: string } | null = null
  #rect: Rect | null = null
  #login: Partial<Record<Platform, BrowserWindow>> = {}
  #timers: NodeJS.Timeout[] = []
  #busy = false
  #stopped = false
  #checkedAt = Date.now()
  /** A página que mostrou o problema atual, e até quando esperar antes de tentar de novo. */
  #blocker: Partial<Record<Platform, { key: string; until: number }>> = {}

  constructor(saved: unknown, private readonly on: Options) {
    const from = (saved ?? {}) as Record<string, unknown>
    this.#paused = from.paused === true
    const signed = (from.signed ?? {}) as Record<string, unknown>
    const most = (from.most ?? {}) as Record<string, unknown>
    for (const platform of PLATFORMS) {
      this.#signed[platform] = signed[platform] === true
      if (Number.isInteger(most[platform])) this.#most[platform] = Math.max(0, Math.min(4, most[platform] as number))
    }
    const partners = (from.partners ?? {}) as Record<string, unknown>
    const gone = (from.gone ?? {}) as Record<string, unknown>
    for (const platform of PLATFORMS) {
      const names = Array.isArray(gone[platform]) ? gone[platform] : []
      this.#gone[platform] = names.filter((one) => typeof one === "string" && channelName(platform, one) === one)
      for (const one of Array.isArray(partners[platform]) ? partners[platform] : []) {
        const name = typeof one?.name === "string" ? channelName(platform, one.name) : null
        if (name && !this.#partners[platform].some((old) => old.name === name)) this.#partners[platform].push({ name, title: typeof one.title === "string" && one.title ? one.title.slice(0, 40) : name, live: null, on: one.on === true })
      }
      this.#synced[platform] = this.#partners[platform].length > 0
      if (!this.#synced[platform]) this.#partners[platform] = on.seed[platform].map((title) => ({ name: title.toLowerCase(), title, live: null, on: true }))
    }
    this.#merge(from.exchange)
    const spent = from.spent as { day?: unknown; hours?: unknown } | undefined
    if (typeof spent?.day === "string" && typeof spent.hours === "number" && Number.isInteger(spent.hours) && spent.hours >= 0) this.#spent = { day: spent.day, hours: spent.hours }
    for (const platform of PLATFORMS) {
      for (const one of Array.isArray(from[platform]) ? from[platform] : []) {
        const name = typeof one?.name === "string" ? channelName(platform, one.name) : null
        if (!name || this.#channels[platform].length === LONGEST || this.#find(platform, name)) continue
        const points = Number.isFinite(one.points) ? one.points : null
        this.#channels[platform].push({ ...this.#fresh(name), own: one.own !== false, title: typeof one.title === "string" && one.title ? one.title.slice(0, 40) : name, photo: typeof one.photo === "string" && PHOTO.test(one.photo) ? one.photo : null, points, readAt: points !== null && Number.isFinite(one.readAt) ? one.readAt : null })
      }
    }
  }

  async start() {
    for (const platform of PLATFORMS) {
      const own = this.#session(platform)
      own.setPermissionRequestHandler((_page, _permission, answer) => answer(false))
      own.setPermissionCheckHandler(() => false)
      own.cookies.on("changed", (_event, cookie) => {
        if (cookie.name === this.on.sites[platform].cookie) void this.#checkLogin(platform)
      })
      await this.#checkLogin(platform)
    }
    this.#join()
    await this.#checkLive()
    this.#timers = [setInterval(() => void this.#tick(), this.on.times.tick), setInterval(() => void this.#checkLive(), this.on.times.live)]
  }

  stop() {
    this.#stopped = true
    this.#timers.forEach(clearInterval)
    for (const key of [...this.#pages.keys()]) this.#close(key)
    this.on.totals.flush()
    this.#save()
  }

  state(now = Date.now()): View {
    const farm = (platform: Platform): Farm => ({
      signed: this.#signed[platform],
      most: this.#most[platform],
      partners: { total: this.#partners[platform].length, live: this.#partners[platform].filter((one) => this.#find(platform, one.name)?.live ?? one.live).length, synced: this.#synced[platform] },
      now: this.#now[platform].filter((name) => this.#pages.has(`${platform}:${name}`)),
      problem: this.#problem[platform],
      today: this.on.totals.sum(platform, 1, now),
      week: this.on.totals.sum(platform, 7, now),
      channels: this.#channels[platform].map((one) => {
        const page = this.#pages.get(`${platform}:${one.name}`)
        const partner = this.#partner(platform, one.name)
        return { name: one.name, partner: partner ? (partner.on ? "on" : "waiting") : null, title: one.title, photo: one.photo, packs: one.packs, live: one.live, watching: !!page && page.since !== null, topic: one.live ? one.topic : null, viewers: one.live ? one.viewers : null, since: page?.startedAt ?? null, gained: page?.gained ?? 0, frame: page?.frame ?? null, points: one.points, readAt: one.readAt, today: this.on.totals.sum(platform, 1, now, one.name).points, height: page?.height || null, error: one.doubts >= 3 ? "O site não respondeu se o canal está ao vivo." : one.error, resting: one.restUntil > now }
      }),
    })
    return { paused: this.#paused, exchange: this.#exchange, refused: this.#refused, hours: this.#hoursToday(now), twitch: farm("twitch"), kick: farm("kick"), shown: this.#shown }
  }

  /** As lives que estão tocando agora. */
  watching(): { platform: Platform; name: string }[] {
    return [...this.#pages.values()].filter((one) => one.since !== null).map(({ platform, name }) => ({ platform, name }))
  }

  /** Se há alguma conta vinculada para assistir. */
  get signed() {
    return PLATFORMS.some((platform) => this.#signed[platform])
  }

  get working() {
    return this.#pages.size > 0
  }

  processes(): Map<string, number[]> {
    return new Map([...this.#pages].map(([key, { view }]) => [key, view.webContents.isDestroyed() || view.webContents.isCrashed() ? [] : view.webContents.mainFrame.framesInSubtree.map((frame) => frame.osProcessId)]))
  }

  add(platform: Platform, text: string) {
    const { names, bad } = channelNames(platform, text)
    const { title } = this.on.sites[platform]
    if (!names.length) throw new Error(`Escreva o nome ou o link de um canal da ${title}.`)
    const fresh = names.filter((name) => !this.#find(platform, name))
    if (!fresh.length) throw new Error(names.length === 1 ? "Esse canal já está na lista." : "Esses canais já estão na lista.")
    if (this.#channels[platform].length + fresh.length > LONGEST) throw new Error(`A lista aceita até ${LONGEST} canais.`)
    this.#gone[platform] = this.#gone[platform].filter((name) => !fresh.includes(name))
    this.#enter(platform, fresh.map((name) => this.#fresh(name)))
    if (bad.length) throw new Error(`Não reconheci: ${bad.slice(0, 3).join(", ")}.`)
  }

  /** A lista de streamers que o jogo está mostrando. Devolve as plataformas em que ela mudou. */
  partners(found: Partners): Platform[] {
    const names = (list: Partner[]) => list.map((one) => `${one.name}:${one.on}`).sort().join()
    const news = PLATFORMS.filter((platform) => found[platform] && (!this.#synced[platform] || names(found[platform]) !== names(this.#partners[platform])))
    for (const platform of PLATFORMS) {
      const list = found[platform]
      if (!list) continue
      // O jogo viu alguém entrar ou sair antes do app: confere na hora.
      const turned = list.filter((one) => { const now = this.#find(platform, one.name); return now && now.live !== one.live && this.#partner(platform, one.name)?.live !== one.live })
      this.#partners[platform] = list
      this.#synced[platform] = true
      this.#askAll(platform, turned.map((one) => this.#find(platform, one.name)!))
    }
    if (news.length) this.#join()
    return news
  }

  /** O ajuste mudou. */
  follow() {
    this.#join()
  }

  /** Deixa as listas como no jogo. O que a pessoa pôs fica, e o que ela tirou não volta. */
  #join() {
    if (!this.on.follow()) return
    for (const platform of PLATFORMS) {
      const list = this.#partners[platform]
      if (!list.length) continue
      this.#channels[platform] = this.#channels[platform].filter((one) => one.own || this.#partner(platform, one.name) || this.#isShown(platform, one.name))
      // Quem já dá bônus vem primeiro.
      const fresh = [...list].sort((a, b) => Number(b.on) - Number(a.on)).filter((one) => !this.#find(platform, one.name) && !this.#gone[platform].includes(one.name)).slice(0, LONGEST - this.#channels[platform].length)
      if (fresh.length) this.#enter(platform, fresh.map(({ name, title, live }) => ({ ...this.#fresh(name), own: false, title, live })))
    }
    this.#save()
    this.#sync()
  }

  setMost(platform: Platform, most: number) {
    if (!Number.isInteger(most) || most < 0 || most > 4) return
    this.#most[platform] = most
    this.#save()
    this.#sync()
  }

  setExchange(change: unknown) {
    this.#refusals = 0
    this.#refused = null
    for (const platform of PLATFORMS) for (const one of this.#channels[platform]) one.redeemAt = 0
    this.#merge(change)
    this.#save()
    this.on.changed()
  }

  #enter(platform: Platform, fresh: Channel[]) {
    this.#channels[platform].push(...fresh)
    this.#save()
    this.on.changed()
    this.#askAll(platform, fresh)
  }

  #askAll(platform: Platform, list: Channel[]) {
    void each(list, async (channel) => {
      await this.#ask(platform, channel)
      this.#sync()
    })
  }

  #merge(change: unknown) {
    const { on, kind, keep, hours } = (change ?? {}) as Partial<Exchange>
    if (typeof on === "boolean") this.#exchange.on = on
    if (kind === "xp" || kind === "capture" || kind === "shiny") this.#exchange.kind = kind
    if (Number.isInteger(keep)) this.#exchange.keep = Math.max(0, Math.min(1_000_000, keep!))
    if (Number.isInteger(hours)) this.#exchange.hours = Math.max(1, Math.min(24, hours!))
  }

  #today = (now: number) => new Date(now).toLocaleDateString("sv-SE")
  #hoursToday = (now: number) => (this.#spent.day === this.#today(now) ? this.#spent.hours : 0)

  remove(platform: Platform, name: string) {
    if (this.#partner(platform, name) && !this.#gone[platform].includes(name)) this.#gone[platform].push(name)
    this.#channels[platform] = this.#channels[platform].filter((one) => one.name !== name)
    if (this.#isShown(platform, name)) this.#shown = null
    this.#save()
    this.#sync()
  }

  place(platform: Platform, name: string, to: number) {
    const list = this.#channels[platform]
    const from = list.findIndex((one) => one.name === name)
    if (from < 0 || !Number.isInteger(to)) return
    list.splice(Math.max(0, Math.min(list.length - 1, to)), 0, ...list.splice(from, 1))
    this.#save()
    this.#sync()
  }

  /** Fura a fila. Se não há vaga, quem entrou por último volta para ela. */
  farmNow(platform: Platform, name: string) {
    const channel = this.#find(platform, name)
    if (!channel) return
    channel.restUntil = 0
    this.#now[platform] = [name, ...this.#now[platform].filter((one) => one !== name)]
    this.#sync()
  }

  /** Vai para o fim da fila, e o próximo entra. */
  pass(platform: Platform, name: string) {
    const list = this.#channels[platform]
    const from = list.findIndex((one) => one.name === name)
    if (from < 0) return
    list.push(...list.splice(from, 1))
    this.#now[platform] = this.#now[platform].filter((one) => one !== name)
    this.#save()
    this.#sync()
  }

  pause(on: boolean) {
    this.#paused = on
    this.#eager = false
    this.#save()
    this.#sync()
  }

  /** Mostra a página de um canal, com som, ou volta a esconder com \`null\`. */
  show(platform: Platform, name: string | null) {
    const before = this.#shown && this.#pages.get(`${this.#shown.platform}:${this.#shown.name}`)
    if (before) {
      before.view.webContents.setAudioMuted(true)
      // O que a pessoa fez ali não é falha, e a qualidade que ela escolheu não fica.
      Object.assign(before, { movedAt: Date.now(), pointsAt: Date.now(), blockedAt: null, preferredAt: null, loweredAt: null, low: null })
    }
    this.#shown = name !== null && this.#find(platform, name) ? { platform, name } : null
    if (this.#shown) this.#open(platform, this.#shown.name).view.webContents.setAudioMuted(false)
    this.#sync()
  }

  hide() {
    if (this.#shown) this.show(this.#shown.platform, null)
  }

  /** Onde a página mostrada aparece. */
  put(rect: Rect | null) {
    this.#rect = rect
    this.#draw()
  }

  /** `start`: o farm liga assim que o login der certo. */
  signIn(platform: Platform, start = false) {
    this.#eager ||= start
    const open = this.#login[platform]
    if (open && !open.isDestroyed()) return open.focus()
    const site = this.on.sites[platform]
    const at = new BrowserWindow({ parent: this.on.window(), width: 1000, height: 760, title: `Entrar na ${site.title}`, backgroundColor: "#191919", webPreferences: { ...PAGE, session: this.#session(platform) } })
    this.#login[platform] = at
    at.removeMenu()
    at.webContents.setAudioMuted(true)
    at.webContents.setWindowOpenHandler(({ url }) => (isWeb(url) || url === "about:blank" ? { action: "allow", overrideBrowserWindowOptions: { parent: at, width: 560, height: 720, autoHideMenuBar: true, webPreferences: PAGE } } : { action: "deny" }))
    // Os atalhos do app não valem numa janela de login.
    at.webContents.on("did-create-window", (child) => child.removeMenu())
    at.on("closed", () => {
      delete this.#login[platform]
      // A pessoa pode ter resolvido ali sem o login mudar. Se não resolveu, o aviso volta.
      if (this.#signed[platform]) this.#solve(platform)
      void this.#checkLogin(platform).then(() => {
        if (!Object.keys(this.#login).length) this.#eager = false
        this.#sync()
      })
    })
    void at.loadURL(site.login).catch(() => {})
  }

  async signOut(platform: Platform) {
    this.#signed[platform] = false
    this.#solve(platform)
    this.#save()
    if (this.#shown?.platform === platform) this.#shown = null
    this.#sync()
    await this.#session(platform).clearStorageData()
    this.on.changed()
  }

  #session = (platform: Platform): Session => session.fromPartition(`persist:live-${platform}`)
  #fresh = (name: string): Channel => ({ name, own: true, title: name, photo: null, packs: null, packsAt: 0, redeemAt: 0, profileAt: 0, live: null, topic: null, viewers: null, restUntil: 0, fails: 0, error: null, points: null, readAt: null, doubts: 0 })
  #find = (platform: Platform, name: string) => this.#channels[platform].find((one) => one.name === name)
  #partner = (platform: Platform, name: string) => this.#partners[platform].find((one) => one.name === name)
  #isShown = (platform: Platform, name: string) => this.#shown?.platform === platform && this.#shown.name === name

  #save() {
    this.on.save({ paused: this.#paused, signed: this.#signed, most: this.#most, exchange: this.#exchange, spent: this.#spent, gone: this.#gone, partners: Object.fromEntries(PLATFORMS.map((platform) => [platform, this.#synced[platform] ? this.#partners[platform].map(({ name, title, on }) => ({ name, title, on })) : []])), ...Object.fromEntries(PLATFORMS.map((platform) => [platform, this.#channels[platform].map(({ name, own, title, photo, points, readAt }) => ({ name, own, title, photo, points, readAt }))])) })
  }

  async #checkLogin(platform: Platform) {
    const site = this.on.sites[platform]
    const signed = (await this.#session(platform).cookies.get({ name: site.cookie })).some((one) => one.value !== "")
    const before = this.#signed[platform]
    const window = this.#login[platform]
    if (signed === before && !(signed && window)) return
    this.#signed[platform] = signed
    this.#save()
    if (signed) {
      this.#solve(platform)
      if (this.#eager) this.#paused = this.#eager = false
      // O site ainda grava o resto do login logo depois do cookie.
      if (window) setTimeout(() => window.isDestroyed() || window.close(), 1500)
    } else this.#trouble(platform, `O login da ${site.title} expirou. Entre de novo.`)
    this.#sync()
  }

  #solve(platform: Platform) {
    this.#problem[platform] = null
    delete this.#blocker[platform]
  }

  #trouble(platform: Platform, text: string, page?: Page) {
    this.#blocker[platform] = page ? { key: `${platform}:${page.name}`, until: Date.now() + this.on.times.human } : undefined
    if (this.#problem[platform] === text) return
    this.#problem[platform] = text
    this.on.log(`${platform}: ${text}`)
    this.on.warn(platform, text)
  }

  /** Pergunta ao site, sem login, se o canal está ao vivo. Sem resposta, fica valendo a última. */
  async #ask(platform: Platform, channel: Channel) {
    const site = this.on.sites[platform]
    const known = ({ title, photo }: { title?: string; photo?: string }) => {
      if (title && title.toLowerCase() === channel.name) channel.title = title
      if (photo && PHOTO.test(photo)) channel.photo = photo
    }
    try {
      const { live, topic, viewers, ...rest } = await site.about(channel.name, look)
      known(rest)
      channel.topic = topic ?? null
      channel.viewers = viewers ?? null
      // A primeira resposta só diz como está, não que algo mudou.
      if (channel.live !== null && channel.live !== live) this.on.note(live ? "live" : "end", platform, channel.name, channel.own)
      channel.live = live
      channel.doubts = 0
    } catch (error) {
      channel.doubts++
      this.on.log(`${platform}: sem saber se ${channel.name} está ao vivo (${(error as Error).message})`)
    }
    try {
      // A hora é marcada antes: um site que recusa não pode receber o mesmo pedido a cada 2 minutos.
      if (site.profile && !channel.photo && Date.now() - channel.profileAt > PROFILE) {
        channel.profileAt = Date.now()
        known(await site.profile(channel.name, look))
      }
      if (site.usual) channel.packs = this.#partner(platform, channel.name)?.on ? site.usual : []
      if (site.packs && Date.now() - channel.packsAt > PACKS) {
        channel.packsAt = Date.now()
        channel.packs = await site.packs(channel.name, look)
      }
    } catch (error) {
      this.on.log(`${platform}: sem os detalhes de ${channel.name} (${(error as Error).message})`)
    }
  }

  async #checkLive() {
    const now = Date.now()
    if (now - this.#checkedAt > this.on.times.live * 3) for (const platform of PLATFORMS) for (const one of this.#channels[platform]) one.live = null
    this.#checkedAt = now
    const all = PLATFORMS.flatMap((platform) => this.#channels[platform].map((channel) => ({ platform, channel })))
    // Mesmo com o farm desligado, a lateral mostra quantos estão ao vivo.
    await each(all, ({ platform, channel }) => this.#ask(platform, channel))
    this.#save()
    this.#sync()
  }

  /** Abre o que falta e fecha o que sobra. */
  #sync() {
    if (this.#stopped) return
    const now = Date.now()
    for (const platform of PLATFORMS) {
      // Uma verificação de humano pode passar com o tempo: tenta de novo sozinho, de meia em meia hora.
      if (this.#problem[platform] && this.#signed[platform] && (this.#blocker[platform]?.until ?? Infinity) <= now) this.#solve(platform)
    }
    const keep = new Set<string>()
    for (const platform of PLATFORMS) {
      if (!this.#paused && this.#signed[platform] && !this.#problem[platform]) {
        this.#now[platform] = choose(this.#channels[platform], now, this.#most[platform], this.#now[platform])
        for (const name of this.#now[platform]) keep.add(`${platform}:${name}`)
      }
    }
    const visit = this.#visit(now)
    if (visit) keep.add(visit)
    if (this.#shown) keep.add(`${this.#shown.platform}:${this.#shown.name}`)
    for (const key of [...this.#pages.keys()]) if (!keep.has(key)) this.#close(key)
    for (const key of keep) {
      const [platform, name] = key.split(":") as [Platform, string]
      this.#open(platform, name)
    }
    this.#draw()
    this.on.changed()
  }

  #open(platform: Platform, name: string): Page {
    const key = `${platform}:${name}`
    const old = this.#pages.get(key)
    if (old) return old
    const now = Date.now()
    const view = new WebContentsView({ webPreferences: { ...PAGE, session: this.#session(platform) } })
    const page: Page = { platform, name, view, movedAt: now, since: null, time: 0, tickAt: now, height: null, claimedAt: null, preferredAt: null, loweredAt: null, low: null, points: null, candidate: null, pointsAt: now, blockedAt: null, startedAt: null, gained: 0, frame: null, frameAt: 0 }
    this.#pages.set(key, page)
    view.setBounds(SIZE)
    view.setBackgroundColor("#191919")
    const web = view.webContents
    web.setAudioMuted(true)
    web.setWindowOpenHandler(({ url }) => {
      if (this.#isShown(platform, name) && isWeb(url)) void shell.openExternal(url)
      return { action: "deny" }
    })
    web.on("will-prevent-unload", (event) => event.preventDefault())
    web.on("dom-ready", () => page.preferredAt === null && void this.#prefer(page))
    web.on("did-fail-load", (_event, code, reason, _url, main) => {
      if (main && code !== -3) this.#offline(page, reason)
    })
    web.on("render-process-gone", (_event, { reason }) => {
      if (reason !== "clean-exit" && this.#pages.get(key) === page) this.#fail(page, "A página da live fechou sozinha.")
    })
    void web.loadURL(this.on.sites[platform].page(name)).catch(() => {})
    return page
  }

  #close(key: string) {
    const page = this.#pages.get(key)
    if (!page) return
    this.#pages.delete(key)
    this.on.window()?.contentView.removeChildView(page.view)
    if (!page.view.webContents.isDestroyed()) page.view.webContents.close()
  }

  /** Só a página mostrada fica na janela. As outras tocam fora dela, sem gastar nada para desenhar. */
  #draw() {
    const window = this.on.window()
    if (!window) return
    for (const page of this.#pages.values()) {
      const inside = window.contentView.children.includes(page.view)
      if (this.#rect && this.#isShown(page.platform, page.name)) {
        page.view.setBounds(this.#rect)
        if (!inside) window.contentView.addChildView(page.view)
      } else if (inside) {
        window.contentView.removeChildView(page.view)
        page.view.setBounds(SIZE)
      }
    }
  }

  #run = (web: WebContents, code: string, limit = 5000): Promise<unknown> => (web.isDestroyed() || web.isCrashed() ? Promise.resolve(undefined) : Promise.race([web.mainFrame.executeJavaScript(code, true), wait(limit)]).catch(() => undefined))

  async #prefer(page: Page) {
    const { prefer } = this.on.sites[page.platform]
    if (!prefer || this.#isShown(page.platform, page.name)) return
    page.preferredAt = Date.now()
    if ((await this.#run(page.view.webContents, prefer)) === false && !page.view.webContents.isDestroyed()) page.view.webContents.reload()
  }

  #again(page: Page, pause: number) {
    setTimeout(() => {
      const web = page.view.webContents
      if (this.#pages.get(`${page.platform}:${page.name}`) === page && !web.isDestroyed()) void web.loadURL(this.on.sites[page.platform].page(page.name)).catch(() => {})
    }, pause)
    this.on.changed()
  }

  /** Sem internet, o canal não tem culpa: tenta de novo sem contar como falha dele. */
  #offline(page: Page, reason: string) {
    const channel = this.#find(page.platform, page.name)
    page.since = null
    page.movedAt = Date.now()
    if (channel) channel.error = "A página não abriu. Confira a internet."
    this.on.log(`${page.platform} ${page.name}: não abriu (${reason})`)
    this.#again(page, this.on.times.tick * 2)
  }

  #fail(page: Page, text: string, now = Date.now()) {
    const channel = this.#find(page.platform, page.name)
    page.since = null
    page.movedAt = now
    if (!channel) return
    channel.error = text
    channel.fails++
    this.on.log(`${page.platform} ${page.name}: ${text} falha ${channel.fails}`)
    if (channel.fails >= 3) return this.#rest(channel, text, now)
    this.#again(page, this.on.times.tick / 2)
  }

  #rest(channel: Channel, text: string, now: number) {
    channel.error = text
    channel.fails = 0
    channel.restUntil = now + this.on.times.rest
    this.#sync()
  }

  async #tick() {
    if (this.#busy) return
    this.#busy = true
    try {
      await Promise.all([...this.#pages.values()].map((page) => this.#read(page)))
      this.on.totals.flush()
      // Um descanso que acabou ou um canal que entrou muda a fila.
      this.#sync()
      this.#trade()
    } finally {
      this.#busy = false
    }
  }

  /** Um canal da fila que já tem pontos para trocar. A página dele abre só até o resgate, sem tirar ninguém da vez. */
  #visit(now: number): string | null {
    // Quem está resgatando fica até terminar, mesmo que outro também já possa.
    if (this.#redeeming) return `${this.#redeeming.platform}:${this.#redeeming.name}`
    if (!this.#exchange.on || this.#paused) return null
    const left = this.#exchange.hours - this.#hoursToday(now)
    for (const platform of PLATFORMS) {
      if (!this.#signed[platform] || this.#problem[platform] || !this.#most[platform]) continue
      const one = this.#channels[platform].find((one) => one.live && one.restUntil <= now && one.redeemAt <= now && !this.#now[platform].includes(one.name) && one.packs && pick(one.packs, this.#exchange.kind, one.points ?? 0, this.#exchange.keep, left))
      if (one) return `${platform}:${one.name}`
    }
    return null
  }

  /** Resgata num canal que já juntou o bastante. Um por vez, e só em quem está sendo farmado. */
  #trade(now = Date.now()) {
    if (!this.#exchange.on || this.#redeeming || this.#paused) return
    const left = this.#exchange.hours - this.#hoursToday(now)
    for (const page of this.#pages.values()) {
      const channel = this.#find(page.platform, page.name)
      // `points` da página já se repetiu em duas leituras. Com a pessoa olhando o canal, quem clica é ela.
      if (!channel?.packs || page.points === null || page.since === null || channel.redeemAt > now || this.#isShown(page.platform, page.name)) continue
      const pack = pick(channel.packs, this.#exchange.kind, page.points, this.#exchange.keep, left)
      if (pack) return void this.#redeem(page, channel, pack, page.points)
    }
  }

  async #redeem(page: Page, channel: Channel, pack: Pack, before: number) {
    const { times, sites } = this.on
    const key = `${page.platform}:${page.name}`
    const site = sites[page.platform]
    const web = page.view.webContents
    const here = () => this.#pages.get(key) === page && !this.#stopped
    this.#redeeming = page
    channel.redeemAt = Date.now() + times.again
    try {
      const answer = (await this.#run(web, redeem(site.rewards, pack), 30_000)) as Redeemed | undefined
      let after: number | null = null
      if (answer?.step === "clicked") {
        // Só vale se o saldo cair. A página recarrega, para a janela de pontos não ficar aberta.
        if (here() && !web.isDestroyed()) web.reload()
        for (const end = Date.now() + times.settle2; Date.now() < end && here(); ) {
          await wait(times.settle2 / 30)
          after = readPoints(((await this.#run(web, site.read(true))) as Reading | undefined)?.points)
          if (after !== null && after <= before - pack.cost / 2) break
        }
      } else if (here() && !web.isDestroyed()) web.reload()
      if (after !== null && after <= before - pack.cost / 2) {
        this.#refusals = 0
        channel.redeemAt = 0
        channel.points = after
        const now = Date.now()
        this.#spent = { day: this.#today(now), hours: this.#hoursToday(now) + pack.hours }
        this.on.redeemed(page.platform, channel.title, `${pack.hours} h de ${{ xp: "+15% de XP", capture: "+15% de captura", shiny: "+15% de chance de shiny" }[pack.kind]}`)
        this.#save()
        // Começa a contar de novo a partir do saldo que sobrou.
        Object.assign(page, { points: after, candidate: null })
      } else if (here()) {
        this.on.log(`${key}: resgate de "${pack.title}" por ${pack.cost} não confirmado (${answer?.step ?? "sem resposta"}; ${answer?.seen.join(" | ") ?? ""})`)
        if (++this.#refusals >= GIVE_UP) {
          this.#exchange.on = false
          this.#refused = "O resgate falhou 3 vezes seguidas e foi desligado. O site pode ter mudado."
          this.#save()
        }
      }
    } finally {
      // O tempo do resgate não é falha do vídeo.
      Object.assign(page, { movedAt: Date.now(), pointsAt: Date.now(), tickAt: Date.now(), preferredAt: null, loweredAt: null })
      this.#redeeming = null
      this.on.changed()
    }
  }

  async #read(page: Page) {
    if (this.#redeeming === page) return
    const { times, sites, totals } = this.on
    const site = sites[page.platform]
    const web = page.view.webContents
    const key = `${page.platform}:${page.name}`
    const channel = this.#find(page.platform, page.name)
    const seen = (await this.#run(web, site.read(!this.#isShown(page.platform, page.name)))) as Reading | undefined
    const now = Date.now()
    const gap = now - page.tickAt
    page.tickAt = now
    if (!channel || this.#stopped || this.#pages.get(key) !== page || this.#redeeming === page) return
    const shown = this.#isShown(page.platform, page.name)
    // O computador dormiu ou travou: esse tempo não foi assistido nem é falha do canal.
    const slept = gap > times.tick * 4
    if (slept) page.movedAt = page.pointsAt = now

    if (seen?.human || seen?.signedOut) {
      // Pode ser só a página abrindo. Vale se continuar assim.
      page.blockedAt ??= now
      page.movedAt = now
      page.since = null
      if (now - page.blockedAt < times.blocked) return
      return this.#trouble(page.platform, seen.human ? `A ${site.title} pediu uma verificação de humano. Abra um canal e responda.` : `A ${site.title} saiu da sua conta. Entre de novo.`, page)
    }
    if (seen) page.blockedAt = null
    if (seen && site.at(seen.path) !== page.name) {
      // Uma raid ou um clique levou a página a outro canal: nada dali conta para este.
      Object.assign(page, { points: null, candidate: null, claimedAt: null, since: null, movedAt: now, pointsAt: now, height: null })
      if (!shown) void web.loadURL(site.page(page.name)).catch(() => {})
      return
    }
    if (seen && this.#problem[page.platform] && this.#signed[page.platform] && (shown || this.#blocker[page.platform]?.key === key)) this.#solve(page.platform)

    page.height = seen?.height || null
    const moving = !!seen?.playing && seen.time !== page.time
    page.time = seen?.time ?? 0
    if (moving) {
      if (page.since !== null && !slept) totals.add(page.platform, page.name, { watched: gap }, now)
      if (page.since === null) page.pointsAt = now
      page.since ??= now
      page.startedAt ??= now
      if (now - page.frameAt > times.frame) {
        page.frameAt = now
        const frame = await this.#run(web, site.frame)
        if (typeof frame === "string" && FRAME.test(frame)) page.frame = frame
      }
      page.movedAt = now
      if (now - page.since >= times.steady) {
        channel.fails = 0
        if (channel.restUntil <= now) channel.error = null
      }
    } else if (shown) page.movedAt = now
    else if (now - page.movedAt > times.stall) return this.#fail(page, "O vídeo não está tocando. Abra o canal para ver se ele pede algo.", now)

    const points = readPoints(seen?.points)
    if (points !== null) this.#count(page, channel, points, now)
    else if (seen && page.since !== null && now - page.pointsAt > times.noPoints && !shown) {
      this.on.log(`${key}: sem saldo na página`)
      return this.#rest(channel, "Este canal não mostra pontos.", now)
    }

    if (site.claim && seen) {
      if (page.claimedAt !== null && !seen.chest) {
        totals.add(page.platform, page.name, { chests: 1 }, now)
        this.on.note("chest", page.platform, page.name, channel.own)
        page.claimedAt = null
      } else if (seen.chest && (page.claimedAt === null || now - page.claimedAt > times.claim)) {
        page.claimedAt = now
        await this.#run(web, site.claim)
      }
    }
    if (moving && !shown) await this.#lower(page, now)
  }

  /** Soma o que subiu. O primeiro saldo e uma queda precisam se repetir: um "0" passageiro faria o saldo inteiro parecer ganho. */
  #count(page: Page, channel: Channel, points: number, now: number) {
    page.pointsAt = now
    if (page.points === null || points < page.points) {
      const again = points === page.candidate
      page.candidate = points
      if (!again) return
    } else if (points > page.points) {
      page.gained += points - page.points
      this.on.totals.add(page.platform, page.name, { points: points - page.points }, now)
    }
    page.candidate = null
    page.points = points
    channel.readAt = now
    if (channel.points === points) return
    channel.points = points
    this.#save()
  }

  /** Mantém a menor qualidade. Se ela subir, baixa de novo. */
  async #lower(page: Page, now: number) {
    const { settle, lower, steady } = this.on.times
    const site = this.on.sites[page.platform]
    const height = page.height ?? 0
    if (height <= 160) return
    if (!site.lower) {
      if (page.preferredAt === null || now - page.preferredAt > lower) await this.#prefer(page)
      return
    }
    if (page.loweredAt !== null) {
      const since = now - page.loweredAt
      if (since < settle) return
      // Sem `low`, o menu não abriu, como num anúncio: tenta de novo logo.
      if (page.low === null ? since < steady : height <= page.low || since < lower) return
    }
    page.loweredAt = now
    page.low = null
    if ((await this.#run(page.view.webContents, site.lower, 9000)) !== true) return
    await wait(settle)
    const after = (await this.#run(page.view.webContents, site.read(false))) as Reading | undefined
    page.low = after?.height || null
  }
}
