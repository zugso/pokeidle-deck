import type { Day } from "./day"
import type { Update } from "./updates"

/** `auto`: o nome ainda é o do app ou o nick do jogo. Depois que a pessoa escolhe um, o app não mexe mais nele. */
export type Account = { id: string; name: string; auto: boolean; open: boolean; muted: boolean; frozen: boolean }
export type Layout = 1 | 2 | 4
/** O que fica guardado: contas em ordem, tamanho da grade, conta de cada espaço e o espaço ativo. */
export type Saved = { accounts: Account[]; layout: Layout; slots: (string | null)[]; active: number }
export type Rect = { x: number; y: number; width: number; height: number }
export type Status = "closed" | "loading" | "open" | "error"
export type AccountView = Account & { status: Status; error: string | null; /** Sem desenho agora, à mão ou por estar fora da grade. */ still: boolean; photo: string | null; photoAt: number | null }
export type Settings = { closeToTray: boolean; keepAwake: boolean; startWithWindows: boolean; /** Avisos do Windows: conta que caiu, live que espera a pessoa, canal que entrou ao vivo. */ noticeFall: boolean; noticeCall: boolean; noticeLive: boolean; /** As listas de lives seguem os streamers do PokeIdle. */ syncChannels: boolean; /** A lateral mostra só o total de cada site, sem os canais. */ hideFarmed: boolean; freezeHidden: boolean; compact: boolean }
export type State = { accounts: AccountView[]; layout: Layout; slots: (string | null)[]; active: number; settings: Settings; lives: Lives; prices: PricesState; update: Update }

export type Platform = "twitch" | "kick"
/** Os bônus que o PokeIdle dá por pontos dos canais. */
export type Bonus = "xp" | "capture" | "shiny"
/** Um bônus à venda num canal. `on`: dá para resgatar agora. */
export type Pack = { kind: Bonus; hours: number; cost: number; title: string; on: boolean }
/** Como trocar pontos por bônus. `keep`: pontos que ficam em cada canal. `hours`: o máximo por dia. */
export type Exchange = { on: boolean; kind: Bonus; keep: number; hours: number }
export type Ranked = { name: string; points: number }
/** O que rendeu, dia por dia, do mais velho para hoje. */
export type Report = { days: (Gain & { day: string; top: Ranked | null })[]; channels: Ranked[] }
/** `watched` em milissegundos. */
export type Gain = { points: number; chests: number; watched: number }
export type Channel = {
  name: string
  /** O nome como o canal escreve, e a foto dele. */
  title: string
  photo: string | null
  /** Os bônus do PokeIdle que ele dá. Vazio: nenhum. `null`: ainda não deu para saber. */
  packs: Pack[] | null
  /** Se ele é um streamer do PokeIdle: `on` já dá bônus por pontos, `waiting` ainda não. */
  partner: "on" | "waiting" | null
  /** `null`: ainda não deu para saber. */
  live: boolean | null
  watching: boolean
  /** O que a live está mostrando, quando o site conta. */
  topic: string | null
  viewers: number | null
  /** Só de quem está sendo farmado: desde quando e quanto já rendeu. */
  since: number | null
  gained: number
  points: number | null
  /** Quando o saldo foi lido. */
  readAt: number | null
  today: number
  /** A altura do vídeo, como 160. */
  height: number | null
  error: string | null
  resting: boolean
}
export type Farm = { signed: boolean; /** Quantas lives ao mesmo tempo, de 0 a 4. */ most: number; /** Os streamers do PokeIdle, e quantos estão ao vivo. `synced`: a lista veio do jogo. */ partners: { total: number; live: number; synced: boolean }; /** Quem está sendo farmado agora. Os outros ao vivo esperam na ordem de `channels`. */ now: string[]; channels: Channel[]; today: Gain; week: Gain; problem: string | null }
export type Lives = { paused: boolean; exchange: Exchange; /** Por que a troca se desligou sozinha. */ refused: string | null; /** Horas de bônus resgatadas hoje. */ hours: number; twitch: Farm; kick: Farm; shown: { platform: Platform; name: string } | null }

/** Uma venda da tabela de preços do jogo, em gemas. Os nicks ficam de fora. `at` é como o jogo escreve: 2027-01-01 19:12. */
export type Sale = { at: string; name: string; price: number; level: number; shiny: boolean; nota: number; iv: number; /** De 1 a 5: o P do jogo. */ power: number; quality: number }
/** O que dá para saber de um Pokémon antes de vender. */
export type Asked = Omit<Sale, "at" | "price">
/** `low` e `high`: onde ficam 7 em cada 10 vendas parecidas. `chance`: de o preço ficar a até 25% do que alguém paga, de 0 a 1. */
export type Answer = { price: number; low: number; high: number; chance: number }
/** `same`: quantas vendas da mesma espécie há nas planilhas. */
export type Quote = Answer & { same: number; similar: Sale[] }
/** O que as planilhas têm: os nomes, e o menor e o maior valor de cada número. */
export type Species = { names: string[]; ranges: Record<"level" | "nota" | "iv" | "quality", [number, number]> }
/** `few`: ainda faltam vendas para calcular. `hit`: quantas das vendas mais novas o preço sugerido acertou, de 0 a 1. */
export type PricesState = { step: "empty" | "few" | "learning" | "ready" | "failed"; sales: number; enough: number; from: string | null; to: string | null; hit: number | null }

/** O que aparece na camada por cima de tudo: um menu no ponto do clique, ou uma pergunta no meio. */
export type MenuIcon = "pencil" | "up" | "down" | "sound" | "muted" | "flake" | "reload" | "play" | "stop" | "close"
export type MenuItem = { id: string; label: string; icon?: MenuIcon; /** Numa lista de escolhas, a que vale agora. */ checked?: boolean; disabled?: boolean; danger?: boolean }
export type Menu = { type: "menu"; label: string; x: number; y: number; items: (MenuItem | "line")[] }
export type Question = { type: "question"; title: string; text: string; yes: string; no: string; /** Uma segunda resposta possível. */ other?: string; danger?: boolean }
export type Sheet = Menu | Question
/** Cada folha tem um número, para a resposta de uma não valer para a seguinte. */
export type Shown = Sheet & { id: number }

/** Memória em MB. */
export type Usage = { accounts: Record<string, number>; /** Por live, como "twitch:canal". */ lives: Record<string, number>; total: number; /** Quanto do processador o app usa, de 0 a 100. */ processor: number | null }

export type Bridge = {
  state(): Promise<State>
  onState(listener: (state: State) => void): () => void
  /** Um dia da história: 0 é hoje, 1 é ontem. */
  day(back: number): Promise<Day>
  report(platform: Platform, days: number): Promise<Report>
  species(): Promise<Species>
  /** `null`: falta algum dado, ou o app ainda está calculando. */
  quote(asked: Asked): Promise<Quote | null>
  /** Pede as planilhas que a pessoa exportou do jogo. */
  importPrices(): Promise<string | null>
  /** Cada pedido devolve o texto do problema, ou `null` se deu certo. */
  add(name: string): Promise<string | null>
  rename(id: string, name: string): Promise<string | null>
  place(id: string, to: number): Promise<string | null>
  show(id: string): Promise<string | null>
  activate(slot: number): Promise<string | null>
  layout(layout: Layout): Promise<string | null>
  open(id: string): Promise<string | null>
  reload(id: string): Promise<string | null>
  mute(id: string, on: boolean): Promise<string | null>
  freeze(id: string, on: boolean): Promise<string | null>
  /** O menu da conta, aberto no ponto da janela. */
  menu(id: string, x: number, y: number): Promise<string | null>
  /** Uma lista de escolhas, com o visual do app. Devolve a escolhida. */
  choose(label: string, x: number, y: number, options: { id: string; label: string }[], now: string): Promise<string | null>
  /** Só na camada de cima: o que mostrar, e a escolha da pessoa. */
  onSheet(listener: (sheet: Shown) => void): () => void
  answer(id: number, value: string | null): Promise<void>
  settings(patch: Partial<Settings>): Promise<string | null>
  /** Com uma tela da interface por cima, as páginas saem da frente. */
  cover(on: boolean): Promise<string | null>
  /** Procura, instala, desiste do download ou guarda que a pessoa viu as novidades. */
  update(action: "check" | "install" | "cancel" | "seen"): Promise<string | null>
  logs(): Promise<string | null>
  signIn(platform: Platform): Promise<string | null>
  signOut(platform: Platform): Promise<string | null>
  /** Aceita vários canais de uma vez. */
  addChannel(platform: Platform, text: string): Promise<string | null>
  setMost(platform: Platform, most: number): Promise<string | null>
  setExchange(change: Partial<Exchange>): Promise<string | null>
  removeChannel(platform: Platform, name: string): Promise<string | null>
  placeChannel(platform: Platform, name: string, to: number): Promise<string | null>
  /** Fura a fila: entra agora no lugar do último. */
  farmNow(platform: Platform, name: string): Promise<string | null>
  /** Dá a vez ao próximo da fila. */
  passChannel(platform: Platform, name: string): Promise<string | null>
  /** Mostra a página do canal dentro do app. `null` esconde de novo. */
  showChannel(platform: Platform, name: string | null): Promise<string | null>
  /** Liga ou desliga o farm. Sem nenhuma conta vinculada, pede para vincular antes. */
  farm(on: boolean): Promise<string | null>
  /** Um atalho ou um aviso pede a tela das contas. */
  onAccounts(listener: () => void): () => void
  /** Um aviso do Windows sobre as lives pede a tela daquela plataforma. */
  onPlatform(listener: (platform: Platform) => void): () => void
  onUsage(listener: (usage: Usage) => void): () => void
  /** Um recado curto do app, como o nick que ele encontrou. */
  onSay(listener: (text: string) => void): () => void
  /** O menu da conta pede à interface para abrir o campo do nome. */
  onRename(listener: (id: string) => void): () => void
}
