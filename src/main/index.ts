import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, Notification, powerSaveBlocker, screen, shell, Tray, utilityProcess, type UtilityProcess, type WebContents } from "electron"
import { spawn } from "node:child_process"
import { readFile } from "node:fs/promises"
import { cpus } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { grid, page, stage, TOP } from "../shared/grid"
import type { Day } from "../shared/day"
import type { Layout, Platform, Rect, Sale, Settings, State } from "../shared/types"
import { Accounts } from "./accounts"
import { dataFolder } from "./folder"
import { type Frame, parseFrame, place, SMALLEST } from "./frame"
import { History } from "./history"
import { OFFICIAL } from "./lives/official"
import { type Partners, readPartners } from "./lives/partners"
import { Lives, PLATFORMS, TIMES } from "./lives/lives"
import { sites } from "./lives/sites"
import { Totals } from "./lives/totals"
import { Log } from "./log"
import { Notices } from "./notices"
import { Overlay } from "./overlay"
import { type Learned, Prices } from "./prices/prices"
import { parseSettings } from "./settings"
import { readSafe, writeSafe } from "./store"
import { Updates } from "./updates"
import { measure, Processor } from "./usage"
import { Views } from "./views"

const here = path.dirname(fileURLToPath(import.meta.url))
/** No app instalado, o nome vem do instalador: assim um instalador de teste não toca nos dados do app de verdade. */
const NAME = app.isPackaged ? app.getName() : "Zugso Deck"
const HIDDEN = "--escondido"
const MINUTE = 60_000
/** Nos testes, um jogo de mentira no próprio computador. Nenhum outro endereço é aceito. */
const fake = /^http:\/\/127\.0\.0\.1:\d+\/$/.test(process.env.DECK_GAME_URL ?? "") ? process.env.DECK_GAME_URL : undefined
/** As versões publicadas. Nos testes, um servidor no próprio computador. */
const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.DECK_UPDATE_URL ?? "") ? process.env.DECK_UPDATE_URL : undefined
/** Fora do app instalado não há o que atualizar. */
const updatable = app.isPackaged || !!local
const releases = local ?? "https://github.com/zugso/pokeidle-deck/releases"
const game = fake ?? "https://pokeidle.io/app"

// Letras suavizadas em cinza: a suavização do Windows deixa bordas coloridas numa interface sem cor.
app.commandLine.appendSwitch("disable-lcd-text")
app.setName(NAME)
app.setPath("userData", process.env.DECK_USER_DATA ?? dataFolder(app.getPath("appData"), NAME))
app.setAppUserModelId(app.isPackaged ? "br.zugso.pokeidledeck" : process.execPath)

let window: BrowserWindow | undefined
let tray: Tray | undefined
let quitting = false
let leaving = false
/** O app abre no Dashboard. */
let covered = true
let blocker: number | undefined
/** Sem guardar o último aviso, ele some da memória e o clique não chega. */
let notice: Notification | undefined

const file = (name: string) => path.join(app.getPath("userData"), name)
const icon = path.join(here, "../../build/icon.png")
const notices = new Notices()
let log: Log
let accounts: Accounts
let settings: Settings
let views: Views
let lives: Lives
let past: History
let totals: Totals
let updates: Updates
let overlay: Overlay
let prices: Prices
const processor = new Processor(cpus().length)
/** Os treinos em andamento, para fechá-los junto com o app. */
const workers = new Set<UtilityProcess>()

const live = () => (window && !window.isDestroyed() ? window : undefined)
const named = (id: string) => accounts.state().accounts.find((one) => one.id === id)

function state(): State {
  const saved = accounts.state()
  const shown = accounts.visible()
  return {
    ...saved,
    settings,
    lives: lives.state(),
    prices: prices.state(),
    update: updates.state,
    // Uma conta aberta que ainda espera a vez dela está abrindo, não fechada.
    accounts: saved.accounts.map((one) => ({ ...one, ...views.state(one.id), ...(one.open && !views.has(one.id) ? { status: "loading" as const } : {}), still: one.open && isStill(one.id, one.frozen, shown) })),
  }
}

/** Com outra tela na frente, nenhuma conta precisa ser desenhada, e o Dashboard usa as fotos. */
const isStill = (id: string, frozen: boolean, shown: string[]) => frozen || covered || (settings.freezeHidden && !shown.includes(id))

let queued = false
/** Junta várias mudanças seguidas num envio só. */
function changed() {
  if (queued) return
  queued = true
  setTimeout(() => {
    queued = false
    live()?.webContents.send("state", state())
    drawTray()
    stayAwake()
  }, 20)
}

/** Põe cada página no lugar certo, abre as que faltam e fecha as que não devem estar abertas. */
function arrange() {
  const at = live()
  if (!at) return
  const saved = accounts.state()
  const shown = accounts.visible()
  const [width, height] = at.getContentSize()
  const area = stage(width, height, settings.compact)
  const cells = grid(saved.layout, area)
  lives.put(covered ? page(area) : null)
  for (const one of saved.accounts) {
    if (!one.open) {
      views.close(one.id)
      continue
    }
    if (!views.has(one.id)) continue
    const slot = saved.slots.slice(0, saved.layout).indexOf(one.id)
    const rect: Rect | null = slot >= 0 && !covered ? page(cells[slot]) : null
    views.place(one.id, rect, isStill(one.id, one.frozen, shown))
  }
  changed()
}

function stayAwake() {
  const awake = settings.keepAwake && (lives.working || accounts.state().accounts.some((one) => one.open))
  if (awake && blocker === undefined) blocker = powerSaveBlocker.start("prevent-app-suspension")
  if (!awake && blocker !== undefined) {
    powerSaveBlocker.stop(blocker)
    blocker = undefined
  }
}

function open(id: string) {
  const account = named(id)
  if (account?.open) views.open(id, account.muted)
  arrange()
}

function reveal() {
  const at = live()
  if (!at) return
  if (at.isMinimized()) at.restore()
  at.show()
  at.focus()
}

let paused: boolean | undefined
/** O menu da bandeja acompanha a pausa do farm. */
function drawTray() {
  const now = !farming()
  if (!tray || paused === now) return
  paused = now
  tray.setContextMenu(Menu.buildFromTemplate([{ label: `Abrir o ${NAME}`, click: reveal }, { label: now ? "Ligar o farm das lives" : "Desligar o farm das lives", click: () => void farm(now) }, { type: "separator" }, { label: "Sair", click: () => app.quit() }]))
}

/** O farm só está ligado de verdade com uma conta vinculada. */
const farming = () => !lives.state().paused && lives.signed

/** Liga ou desliga o farm. Sem conta, pede para vincular uma, e o farm liga sozinho depois do login. */
async function farm(on: boolean) {
  if (!on || lives.signed) return lives.pause(!on)
  reveal()
  const answer = await overlay.open({ type: "question", title: "Vincule uma conta para ligar o farm", text: "O app assiste às lives com a sua conta da Twitch ou da Kick. Você entra na página do próprio site, e o farm liga sozinho em seguida. Depois dá para vincular a outra também.", no: "Agora não", other: "Entrar na Twitch", yes: "Entrar na Kick" })
  if (answer) lives.signIn(answer === "other" ? "twitch" : "kick", true)
}

/** Acompanha a lista de streamers quando a pessoa a abre no jogo. */
async function readLists() {
  for (const one of accounts.state().accounts) {
    if (!one.open) continue
    const found: Partners | null = readPartners(await views.partners(one.id))
    for (const platform of found ? lives.partners(found) : []) say(`Streamers da ${platform === "kick" ? "Kick" : "Twitch"} atualizados: ${found![platform]!.length} canais`)
  }
}

const say = (text: string) => live()?.webContents.send("say", text)

/** Treina o modelo num processo à parte, para não disputar com os jogos. */
function train(sales: Sale[]): Promise<Learned> {
  return new Promise((done, fail) => {
    const child = utilityProcess.fork(path.join(here, "trainer.js"), [], { serviceName: `${NAME} - preços`, stdio: "ignore" })
    workers.add(child)
    let settled = false
    const finish = (action: () => void) => {
      if (settled) return
      settled = true
      workers.delete(child)
      action()
    }
    child.on("message", (message: { ok?: boolean; learned?: Learned; error?: string }) => {
      finish(() => {
        child.kill()
        if (message?.ok && message.learned) done(message.learned)
        else fail(new Error(message?.error ?? "o treino não respondeu."))
      })
    })
    child.on("exit", (code) => finish(() => fail(new Error(`o treino fechou sem resposta (${code}).`))))
    child.on("spawn", () => child.postMessage(sales))
  })
}

/** As planilhas exportadas do jogo entram nas vendas já guardadas. */
async function importPrices(files: string[]): Promise<string | null> {
  let fresh = 0
  const wrong: string[] = []
  for (const one of files) {
    try {
      const text = await readFile(one, "utf8")
      fresh += prices.add([text])
    } catch (error) {
      const why = (error as Error).message
      log.write(`preços: ${why}`)
      wrong.push(files.length > 1 ? `${path.basename(one)}: ${why}` : why)
    }
  }
  if (fresh) {
    log.write(`preços: ${fresh} vendas novas`)
    say(`Preços: ${fresh} ${fresh === 1 ? "venda nova" : "vendas novas"}.`)
  }
  return wrong.length ? wrong.join(" ") : null
}

async function pickPrices(): Promise<string | null> {
  const at = live()
  if (!at) return null
  const picked = await dialog.showOpenDialog(at, {
    title: "Importar planilhas de preços",
    buttonLabel: "Importar",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Planilhas de preços do PokeIdle", extensions: ["csv"] }],
  })
  if (picked.canceled || !picked.filePaths.length) return null
  return importPrices(picked.filePaths)
}

/** Uma planilha baixada pela própria página do jogo entra sozinha. */
function collectSheet(one: string) {
  void importPrices([one]).then((problem) => problem && say(`Planilha de preços: ${problem}`))
}

/** Dá nome às contas que ainda usam o automático. */
async function readNicks() {
  for (const one of accounts.state().accounts) {
    if (!one.auto || !one.open) continue
    const nick = await views.nick(one.id)
    if (!accounts.nick(one.id, nick)) continue
    say(`Conta identificada: ${named(one.id)?.name}`)
    changed()
  }
}

/** Marca no histórico o que está rodando agora. */
function beat() {
  const now = Date.now()
  for (const one of accounts.state().accounts) if (views.state(one.id).status === "open") past.touch(`account:${one.id}`, "", one.name, now)
  for (const { platform, name } of lives.watching()) past.touch(platform, name, "", now)
}

function day(back: unknown): Day {
  const now = Date.now()
  const one = past.day(Number.isInteger(back) ? Math.max(0, Math.min(29, back as number)) : 0, now)
  return { ...one, gains: { twitch: totals.sum("twitch", 1, one.start), kick: totals.sum("kick", 1, one.start) } }
}

function sendUsage() {
  const metrics = app.getAppMetrics()
  const at = live()
  if (at?.isVisible() && !at.isMinimized()) at.webContents.send("usage", { ...measure(metrics, views.processes(), lives.processes()), processor: processor.measure(metrics, Date.now()) })
}

/** O jogo avisou que sair agora pode custar uma entrada paga. */
function mayLeave(id: string): Promise<boolean> {
  reveal()
  return overlay.ask({ title: `Sair do jogo em “${named(id)?.name ?? "conta"}”?`, text: "O PokeIdle avisa que você pode perder uma entrada paga em uso, como boss, Safari ou Torre.", no: "Ficar no jogo", yes: "Sair mesmo assim", danger: true })
}

function reopen() {
  leaving = false
  for (const one of accounts.state().accounts) open(one.id)
}

/** Fecha as contas, uma por uma. Se a pessoa preferir ficar em uma, as outras voltam e a resposta é `false`. */
async function closeAll(): Promise<boolean> {
  leaving = true
  for (const { id } of accounts.state().accounts) {
    if (await views.leave(id)) continue
    reopen()
    return false
  }
  return true
}

async function leave() {
  // Já há uma pergunta esperando, talvez com a janela escondida: mostra.
  if (leaving) return void (overlay.sheet && reveal())
  if (await closeAll()) finish()
}

/** Abre o instalador da versão nova e sai. Ele instala sem perguntas e abre o app de novo. */
async function install(file: string): Promise<boolean> {
  if (leaving || !(await closeAll())) return false
  try {
    await new Promise<void>((done, fail) => {
      const child = spawn(file, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" })
      child.once("error", fail)
      child.once("spawn", () => (child.unref(), done()))
    })
  } catch (error) {
    reopen()
    throw error
  }
  finish()
  return true
}

function finish() {
  quitting = true
  updates.stop()
  for (const one of workers) one.kill()
  workers.clear()
  for (const { id } of accounts.state().accounts) past.ended(`account:${id}`, Date.now())
  past.flush()
  lives.stop()
  app.quit()
}

function warn(on: boolean, key: string, title: string, body: string, click: () => void) {
  // Um aviso do Windows faz o Electron apontar o atalho do Menu Iniciar para este programa: um teste estragaria o do app instalado.
  if (fake || local) return
  if (!on || !Notification.isSupported() || !notices.allow(key, Date.now())) return
  notice = new Notification({ title, body, icon })
  notice.on("click", () => {
    click()
    reveal()
  })
  notice.show()
}

function openAccount(id: string) {
  accounts.show(id)
  live()?.webContents.send("accounts", null)
  arrange()
}

function openPlatform(platform: Platform) {
  lives.hide()
  live()?.webContents.send("platform", platform)
}

function trouble(id: string, text: string) {
  const name = named(id)?.name
  if (name) warn(settings.noticeFall, id, name, text, () => openAccount(id))
}

async function remove(id: string) {
  const account = named(id)
  if (!account) return
  const sure = await overlay.ask({ title: `Remover “${account.name}”?`, text: "O login salvo desta conta sai do Zugso Deck. A conta continua existindo no jogo.", no: "Cancelar", yes: "Remover", danger: true })
  if (!sure || !named(id) || !(await views.leave(id))) return
  accounts.remove(id)
  past.only(accounts.state().accounts.map((one) => one.id))
  views.close(id)
  arrange()
  await views.erase(id)
}

async function change(id: string, patch: Parameters<Accounts["patch"]>[1]) {
  if (patch.open === false) {
    if (!(await views.leave(id))) return
    past.ended(`account:${id}`, Date.now())
  }
  accounts.patch(id, patch)
  if (patch.open) open(id)
  if (patch.muted !== undefined) views.mute(id, patch.muted)
  arrange()
}

const point = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0)

async function menu(id: string, x: unknown, y: unknown) {
  const all = accounts.state().accounts
  const where = all.findIndex((one) => one.id === id)
  const one = all[where]
  if (!one) return
  const choice = await overlay.open({
    type: "menu",
    label: one.name,
    x: point(x),
    y: point(y),
    items: [
      { id: "rename", label: "Renomear", icon: "pencil" },
      { id: "up", label: "Mover para cima", icon: "up", disabled: where === 0 },
      { id: "down", label: "Mover para baixo", icon: "down", disabled: where === all.length - 1 },
      "line",
      { id: "mute", label: one.muted ? "Ligar o som" : "Silenciar", icon: one.muted ? "sound" : "muted" },
      { id: "freeze", label: one.frozen ? "Descongelar" : "Congelar", icon: "flake", disabled: !one.open },
      { id: "reload", label: "Recarregar", icon: "reload", disabled: !one.open },
      "line",
      { id: "open", label: one.open ? "Fechar" : "Abrir", icon: one.open ? "stop" : "play" },
      { id: "remove", label: "Remover", icon: "close", danger: true },
    ],
  })
  // A conta pode ter mudado com o menu aberto.
  const now = named(id)
  if (!choice || !now) return
  if (choice === "rename") live()?.webContents.send("rename", id)
  if (choice === "up" || choice === "down") (accounts.move(id, choice === "up" ? -1 : 1), arrange())
  if (choice === "mute") await change(id, { muted: !now.muted })
  if (choice === "freeze") await change(id, { frozen: !now.frozen })
  if (choice === "reload") views.reload(id)
  if (choice === "open") await change(id, { open: !now.open })
  if (choice === "remove") await remove(id)
}

function applySettings(patch: Partial<Settings>) {
  const before = settings
  settings = parseSettings(patch, settings)
  writeSafe(file("ajustes.json"), settings)
  if (settings.syncChannels && !before.syncChannels) lives.follow()
  if (app.isPackaged && before.startWithWindows !== settings.startWithWindows) app.setLoginItemSettings({ openAtLogin: settings.startWithWindows, args: [HIDDEN] })
  arrange()
}

function known(platform: unknown): Platform {
  const found = PLATFORMS.find((one) => one === platform)
  if (!found) throw new Error("Plataforma desconhecida.")
  return found
}

/** Cada pedido da interface. Um problema volta como texto para aparecer na tela. */
const asks: Record<string, (...args: any[]) => unknown> = {
  add: (name) => open(accounts.add(String(name)).id),
  rename: (id, name) => (accounts.rename(id, String(name)), arrange()),
  place: (id, to) => (accounts.place(id, to), arrange()),
  show: (id) => (accounts.show(id), arrange()),
  activate: (slot) => (accounts.activate(slot), arrange()),
  layout: (layout: Layout) => (accounts.setLayout(layout), arrange()),
  open: (id) => change(id, { open: true }),
  reload: (id) => views.reload(id),
  mute: (id, on) => change(id, { muted: on === true }),
  freeze: (id, on) => change(id, { frozen: on === true }),
  menu: (id, x, y) => void menu(id, x, y).catch((error: Error) => log.write(`menu: ${error.message}`)),
  settings: (patch) => applySettings(patch),
  cover: (on) => {
    covered = on === true
    // Sem a tela de lives, um canal aberto ficaria por cima de outra tela ou tocando escondido.
    if (!covered) lives.hide()
    arrange()
  },
  signIn: (platform) => lives.signIn(known(platform)),
  signOut: (platform) => lives.signOut(known(platform)),
  setMost: (platform, most) => lives.setMost(known(platform), most),
  setExchange: (change) => lives.setExchange(change),
  addChannel: (platform, text) => lives.add(known(platform), String(text)),
  removeChannel: (platform, name) => lives.remove(known(platform), String(name)),
  placeChannel: (platform, name, to) => lives.place(known(platform), String(name), to),
  showChannel: (platform, name) => lives.show(known(platform), name === null ? null : String(name)),
  farmNow: (platform, name) => lives.farmNow(known(platform), String(name)),
  passChannel: (platform, name) => lives.pass(known(platform), String(name)),
  farm: (on) => void farm(on === true).catch((error: Error) => log.write(`farm: ${error.message}`)),
  update: (action) => (action === "check" ? updates.check(true) : action === "install" ? void updates.update() : action === "cancel" ? updates.cancel() : action === "seen" ? updates.seen() : undefined),
  logs: () => shell.openPath(log.folder).then(() => {}),
  importPrices: () => pickPrices(),
}

/** A interface. A camada de cima é a mesma página, com outra parte. */
const show = (page: WebContents, hash = "") =>
  process.env.ELECTRON_RENDERER_URL && !app.isPackaged ? page.loadURL(`${process.env.ELECTRON_RENDERER_URL}#${hash}`) : page.loadFile(path.join(here, "../renderer/index.html"), { hash })

function createWindow() {
  const frame = parseFrame(readSafe(file("janela.json")))
  const at = (window = new BrowserWindow({
    ...place(frame, screen.getAllDisplays().map((one) => one.workArea)),
    minWidth: SMALLEST.width,
    minHeight: SMALLEST.height,
    show: false,
    title: NAME,
    icon,
    backgroundColor: "#101114",
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#101114", symbolColor: "#d3d5df", height: TOP - 1 },
    webPreferences: { preload: path.join(here, "../preload/index.cjs"), sandbox: true, contextIsolation: true, spellcheck: false },
  }))
  // Maximizar também mostra a janela: escondido, isso fica para a primeira vez que ela aparecer.
  at.setMenuBarVisibility(false)
  if (frame?.maximized) process.argv.includes(HIDDEN) ? at.once("show", () => at.maximize()) : at.maximize()
  at.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  at.webContents.on("will-navigate", (event) => event.preventDefault())
  at.webContents.on("render-process-gone", (_event, { reason }) => {
    log.write(`interface fechou: ${reason}`)
    // Ela volta no Dashboard: um canal aberto ficaria por cima.
    lives.hide()
    if (!quitting) setTimeout(() => live()?.webContents.reload(), 500)
  })
  at.once("ready-to-show", () => {
    if (!process.argv.includes(HIDDEN)) fake ? at.showInactive() : at.show()
  })
  at.on("resize", arrange)
  at.on("resize", () => overlay.fit())
  for (const event of ["enter-full-screen", "leave-full-screen", "restore", "show"] as const) at.on(event as "show", arrange)
  // Escondida, ela não recebe as medidas: ao voltar, não mostra números velhos.
  for (const event of ["restore", "show"] as const) at.on(event as "show", sendUsage)
  if (updatable) for (const event of ["show", "focus"] as const) at.on(event as "show", () => void updates.look())
  let saving: NodeJS.Timeout | undefined
  const keep = () => {
    clearTimeout(saving)
    saving = setTimeout(() => {
      if (live() && !at.isMinimized() && !at.isFullScreen()) writeSafe(file("janela.json"), { ...at.getNormalBounds(), maximized: at.isMaximized() } satisfies Frame)
    }, 400)
  }
  at.on("resize", keep)
  at.on("move", keep)
  at.on("close", (event) => {
    if (quitting) return
    event.preventDefault()
    if (settings.closeToTray) at.hide()
    else void leave()
  })
  at.on("closed", () => {
    window = undefined
    app.quit()
  })
  void show(at.webContents)
}

/** Atalhos que valem até com o teclado dentro do jogo. O menu em si nunca aparece. */
function shortcuts() {
  const go = (index: number) => () => {
    const one = accounts.state().accounts[index]
    if (one && !overlay.sheet) openAccount(one.id)
  }
  const active = () => {
    const { slots, active } = accounts.state()
    if (slots[active] && !covered && !overlay.sheet) views.reload(slots[active])
  }
  const items = [0, 1, 2, 3].map((index) => ({ label: `Conta ${index + 1}`, accelerator: `CmdOrCtrl+${index + 1}`, click: go(index) }))
  return Menu.buildFromTemplate([{ label: NAME, submenu: [...items, { label: "Recarregar", accelerator: "F5", click: active }, { label: "Recolher", accelerator: "CmdOrCtrl+B", click: () => applySettings({ compact: !settings.compact }) }] }])
}

function start() {
  Menu.setApplicationMenu(shortcuts())
  log = new Log(file("registros"))
  log.write(`aberto, versão ${app.getVersion()}`)
  settings = parseSettings(readSafe(file("ajustes.json")))
  accounts = new Accounts(readSafe(file("contas.json")), (saved) => writeSafe(file("contas.json"), saved))
  overlay = new Overlay({ preload: path.join(here, "../preload/index.cjs"), window: live, load: (view) => show(view.webContents, "camada") })
  past = new History(readSafe(file("historico.json")), (data) => writeSafe(file("historico.json"), data))
  totals = new Totals(readSafe(file("totais.json")), (data) => writeSafe(file("totais.json"), data))
  const salesFile = file("precos.json")
  const modelFile = file("precos-modelo.json")
  prices = new Prices(readSafe(salesFile), {
    save: (data) => writeSafe(salesFile, data, 0),
    load: () => readSafe(modelFile),
    keep: (data) => writeSafe(modelFile, data, 0),
    train,
    changed,
    log: (text) => log.write(text),
  })
  // Rastros de contas removidas em versões antigas. Sem nenhuma conta, a lista pode só não ter aberto: nada é apagado.
  if (accounts.state().accounts.length) past.only(accounts.state().accounts.map((one) => one.id))
  past.note({ at: Date.now(), lane: "app", kind: "app", who: String(accounts.state().accounts.filter((one) => one.open).length) })
  views = new Views({
    game,
    retry: fake ? [500, 1000, 2000] : [5_000, 15_000, MINUTE],
    settle: fake ? 1000 : 15_000,
    steady: fake ? 3000 : MINUTE,
    window: live,
    changed,
    focused: (id) => {
      const slot = accounts.visible().length ? accounts.state().slots.indexOf(id) : -1
      if (slot >= 0) accounts.activate(slot)
      changed()
    },
    trouble,
    fell: (id, why) => past.fell(`account:${id}`, named(id)?.name ?? "Conta", why, Date.now()),
    back: (id) => past.back(`account:${id}`, Date.now()),
    mayLeave,
    raise: () => overlay.raise(),
    camera: () => overlay.ask({ title: "O PokeIdle quer usar a sua câmera", text: "Permita só se você estiver fazendo a verificação de identidade do jogo.", no: "Não permitir", yes: "Permitir" }),
    sheet: collectSheet,
    log: (text) => log.write(text),
  })
  lives = new Lives(readSafe(file("lives.json")), {
    sites: sites(fake),
    seed: fake ? { twitch: [], kick: [] } : OFFICIAL,
    follow: () => settings.syncChannels,
    times: fake ? { tick: 300, live: 900, stall: 1500, steady: 1200, noPoints: 2500, rest: 4000, claim: 1500, settle: 700, lower: 2000, blocked: 900, human: 60_000, again: 3000, settle2: 6000 } : TIMES,
    totals,
    window: live,
    save: (data) => writeSafe(file("lives.json"), data),
    changed,
    warn: (platform, text) => {
      past.note({ at: Date.now(), lane: platform, kind: "call", who: text })
      warn(settings.noticeCall, platform, "Lives", text, () => openPlatform(platform))
    },
    note: (kind, platform, channel, own) => {
      // Com dezenas de streamers na lista, cada entrada e saída encheria o Dashboard. Só os canais da pessoa contam.
      if (own || kind === "chest") past.note({ at: Date.now(), lane: platform, kind, who: channel })
      if (kind === "live") warn(settings.noticeLive, `${platform}:${channel}`, channel, `Entrou ao vivo na ${platform === "kick" ? "Kick" : "Twitch"}.`, () => openPlatform(platform))
    },
    redeemed: (platform, channel, what) => past.note({ at: Date.now(), lane: platform, kind: "redeem", who: channel, what }),
    log: (text) => log.write(text),
  })
  updates = new Updates({
    version: app.getVersion(),
    directory: file("atualizacao"),
    base: releases,
    fetch: (url, init) => net.fetch(url, { ...init, credentials: "omit" }),
    install,
    emit: changed,
    log: (text) => log.write(text),
    ...(local ? { every: 1000 } : {}),
  })
  if (updatable) updates.start()
  prices.start()
  ipcMain.handle("day", (event, back: unknown) => (event.sender === live()?.webContents ? day(back) : undefined))
  ipcMain.handle("report", (event, platform: unknown, days: unknown) => (event.sender === live()?.webContents ? totals.report(known(platform), days === 30 || days === 90 ? days : 7, Date.now()) : undefined))
  ipcMain.handle("species", (event) => (event.sender === live()?.webContents ? prices.species() : undefined))
  ipcMain.handle("quote", (event, asked: unknown) => (event.sender === live()?.webContents ? prices.quote(asked) : null))
  ipcMain.handle("choose", (event, label: unknown, x: unknown, y: unknown, options: unknown, now: unknown) => {
    if (event.sender !== live()?.webContents || !Array.isArray(options)) return null
    const items = options.slice(0, 30).map((one) => ({ id: String(one?.id), label: String(one?.label), checked: one?.id === now }))
    return overlay.open({ type: "menu", label: String(label), x: point(x), y: point(y), items })
  })
  ipcMain.handle("answer", (event, id: unknown, value: unknown) => {
    if (event.sender === overlay.contents) overlay.reply(id, value)
  })
  ipcMain.handle("state", (event) => (event.sender === live()?.webContents ? state() : undefined))
  ipcMain.handle("ask", async (event, name: unknown, ...args: unknown[]) => {
    if (event.sender !== live()?.webContents || typeof name !== "string" || !Object.hasOwn(asks, name)) return "Pedido recusado."
    try {
      await asks[name](...args)
      return null
    } catch (error) {
      log.write(`${name}: ${(error as Error).message}`)
      return (error as Error).message
    }
  })
  createWindow()
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 32, height: 32 }))
  tray.setToolTip(NAME)
  tray.on("click", reveal)
  drawTray()
  // Uma de cada vez, para quatro jogos não carregarem no mesmo instante.
  accounts.state().accounts.filter((one) => one.open).forEach((one, i) => setTimeout(() => open(one.id), i * (fake ? 50 : 1200)))
  arrange()
  void lives.start()
  setInterval(() => void readNicks(), fake ? 400 : 5_000)
  setInterval(() => void readLists(), fake ? 400 : 2_000)
  setInterval(sendUsage, 2_000)
  setInterval(beat, fake ? 500 : 30_000)
  setInterval(() => past.flush(Date.now()), MINUTE)
  // No Dashboard as fotos são o que a pessoa olha: uma por minuto, com a janela à vista.
  setInterval(() => covered && live()?.isVisible() && !live()?.isMinimized() && void views.snapAll(), fake ? 4000 : MINUTE)
  setInterval(() => void views.snapAll(), fake ? 4000 : 5 * MINUTE)
}

process.on("uncaughtException", (error) => log?.write(`erro: ${error.stack ?? error.message}`))
process.on("unhandledRejection", (error) => log?.write(`erro: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`))

// Aberto duas vezes, o jogo conectaria cada conta de novo. A segunda vez só mostra a janela que já existe.
if (!app.requestSingleInstanceLock()) app.exit(0)
else {
  app.on("second-instance", reveal)
  app.on("before-quit", (event) => {
    if (quitting || !live()) return
    event.preventDefault()
    void leave()
  })
  app.on("window-all-closed", () => app.quit())
  void app.whenReady().then(start)
}
