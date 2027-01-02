import { type DragEvent, type ReactNode, useEffect, useRef, useState } from "react"
import { stage } from "../../shared/grid"
import type { Bonus, Channel, Exchange, Farm, Platform, State, Usage } from "../../shared/types"
import type { Run } from "./App"
import { useSize } from "./Cells"
import { History } from "./History"
import { Face } from "./Face"
import { Icon } from "./Icon"
import { Choice, Head, Panel, Switch } from "./ui"
import { describeChannel, lapse, megabytes, points, TITLES } from "./words"

const EXAMPLE = { twitch: "twitch.tv/canal", kick: "kick.com/canal" }
const BONUS: Record<Bonus, string> = { xp: "+15% de XP", capture: "+15% de captura", shiny: "+15% de chance de shiny" }
const HOURS = [1, 3, 5, 10, 15, 24]

/** A página de um canal aberta dentro do app, para a pessoa resgatar o que quiser. */
function Shown({ state, run, platform, name }: { state: State; run: Run; platform: Platform; name: string }) {
  const { width, height } = useSize()
  const area = stage(width, height, state.settings.compact)
  return (
    <main>
      <section className="cell" aria-label={name} style={{ left: area.x, top: area.y, width: area.width, height: area.height }}>
        <header className="shown">
          <button className="back" onClick={() => void run(window.deck.showChannel(platform, null))}>
            <Icon name="back" />
            Voltar
          </button>
          <strong>{name}</strong>
          <span className="memory">O farm continua ao voltar</span>
        </header>
        <div className="note loading"><p>Abrindo o canal...</p></div>
      </section>
    </main>
  )
}

/** O resgate automático: a chave, o que ela faz e as três escolhas. */
function Exchanger({ exchange, hours, refused, run }: { exchange: Exchange; hours: number; refused: string | null; run: Run }) {
  const set = (change: Partial<Exchange>) => void run(window.deck.setExchange(change))
  const [keep, setKeep] = useState(String(exchange.keep))
  useEffect(() => setKeep(String(exchange.keep)), [exchange.keep])
  const save = () => set({ keep: Number(keep.replace(/\D/g, "")) || 0 })
  return (
    <section className="panel exchange" aria-label="Resgate automático">
      <header>
        <h2>Resgate automático</h2>
        <span className={refused ? "note-text why" : "note-text"}>{refused ?? (exchange.on ? `${hours} de ${exchange.hours} h resgatadas hoje` : "Troca os pontos dos canais por bônus no PokeIdle")}</span>
        <div className="side-actions">
          <Switch label="Resgatar bônus do PokeIdle" on={exchange.on} turn={(on) => set({ on })} />
        </div>
      </header>
      <div className={exchange.on ? "fields" : "fields off"}>
        <span className="exchange-field">
          <span className="exchange-label">Bônus</span>
          <Choice label="Qual bônus" value={exchange.kind} options={(Object.keys(BONUS) as Bonus[]).map((id) => ({ id, label: BONUS[id] }))} pick={(kind) => set({ kind: kind as Bonus })} />
        </span>
        <label className="exchange-field">
          <span className="exchange-label">Guardar por canal</span>
          <input aria-label="Pontos para guardar em cada canal" inputMode="numeric" value={keep} onChange={(event) => setKeep(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === "Enter" && save()} />
        </label>
        <span className="exchange-field">
          <span className="exchange-label">Limite por dia</span>
          <Choice label="Limite por dia" value={String(exchange.hours)} options={[...new Set([...HOURS, exchange.hours])].sort((a, b) => a - b).map((one) => ({ id: String(one), label: `${one} h` }))} pick={(hours) => set({ hours: Number(hours) })} />
        </span>
      </div>
    </section>
  )
}

/** Quanto falta para o próximo resgate neste canal. */
function missing(one: Channel, exchange: Exchange, now: boolean): string {
  const cost = one.packs?.filter((pack) => pack.on && pack.kind === exchange.kind).sort((a, b) => a.cost - b.cost)[0]?.cost
  if (!exchange.on || !cost || one.points === null) return ""
  const left = cost + exchange.keep - one.points
  return left > 0 ? `faltam ${points(left)}` : now ? "resgatando" : "vai resgatar"
}

/** Uma live no ar. Quem está na vez e quem espera usam as mesmas colunas: lugar, foto, nome, ganho, saldo e o que fazer. */
function Live({ one, place, platform, on, next, memory, exchange, run }: { one: Channel; /** O lugar na fila. `null`: está sendo assistido. */ place: number | null; platform: Platform; on: boolean; next?: Channel; memory?: number; exchange: Exchange; run: Run }) {
  const now = place === null
  const status = now
    ? one.watching ? `Assistindo há ${lapse(one.since ? Date.now() - one.since : 0)}` : (one.error ?? "Abrindo a live...")
    : one.resting ? (one.error ?? "Tenta de novo em alguns minutos") : one.viewers ? `${points(one.viewers)} assistindo` : "Ao vivo"
  return (
    <>
      <span className="place">{now ? <i className={`sign ${one.watching ? "open" : one.error ? "error" : "loading"}`} /> : one.resting ? "" : place}</span>
      <button className="face" title="Abrir o canal" aria-label={`Abrir canal de ${one.title}`} onClick={() => void run(window.deck.showChannel(platform, one.name))}><Face one={one} /></button>
      <span className="text" title={[one.topic, now && one.height ? `Vídeo em ${one.height}p` : "", now ? megabytes(memory) : ""].filter(Boolean).join("\n") || undefined}>
        <span className="name">{one.title}</span>
        <span className={one.error && !one.watching ? "meta why" : "meta"}>{status}{one.partner === "waiting" ? ", ainda sem bônus" : ""}</span>
      </span>
      <span className="figure won" title="Pontos ganhos nesta live">{now && one.watching ? `+${points(one.gained)}` : ""}</span>
      <span className="figure" title={one.readAt ? `Saldo lido: ${new Date(one.readAt).toLocaleString("pt-BR", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : undefined}>
        <b>{one.points === null ? "" : points(one.points)}</b>
        <small>{missing(one, exchange, now)}</small>
      </span>
      {now
        ? <button disabled={!next} title={next ? `Entra ${next.title}, e ${one.title} vai para o fim da fila` : "Ninguém na fila para entrar no lugar"} onClick={() => void run(window.deck.passChannel(platform, one.name))}>Pular</button>
        : <button disabled={!on} title={on ? "Entra agora, no lugar do último que entrou" : "Ligue o farm primeiro"} onClick={() => void run(window.deck.farmNow(platform, one.name))}>Assistir</button>}
      <button className="bare" aria-label={`Remover ${one.name}`} title="Remover da lista" onClick={() => void run(window.deck.removeChannel(platform, one.name))}><Icon name="close" /></button>
    </>
  )
}

/** Um assunto recolhido: o título com um resumo, e o resto só para quem abrir. */
function Fold({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="next" />
        {title}
        <span>{summary}</span>
      </button>
      {open && <div className="folded">{children}</div>}
    </div>
  )
}

/** A tela Farm: um resumo, a chave de ligar, e cada site no seu lado. */
export function FarmPage({ state, usage, run }: { state: State; usage: Usage; run: Run }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const { lives } = state
  if (lives.shown) return <Shown state={state} run={run} platform={lives.shown.platform} name={lives.shown.name} />

  const both = [lives.twitch, lives.kick]
  const sum = (count: (farm: Farm) => number) => both.reduce((all, farm) => all + count(farm), 0)
  const on = !lives.paused && both.some((farm) => farm.signed)
  const now = sum((farm) => farm.now.length)
  const online = sum((farm) => farm.channels.filter((one) => one.live).length)
  const today = sum((farm) => farm.today.points)
  return (
    <main className="page lives">
      <div>
        <Head title="Farm" focus={title} text={[on && now ? `Assistindo ${now} de ${online} streamers online.` : online === 1 ? "1 streamer online." : `${online || "Nenhum"} streamer${online > 1 ? "s" : ""} online.`, today ? `${points(today)} pontos hoje.` : ""].filter(Boolean).join(" ")}>
          <label className="on-off">
            {on ? "Ligado" : "Desligado"}
            <Switch label="Farm" on={on} turn={() => void run(window.deck.farm(!on))} />
          </label>
        </Head>
        <Exchanger exchange={lives.exchange} hours={lives.hours} refused={lives.refused} run={run} />
        <div className="pair">
          <Site state={state} usage={usage} run={run} platform="twitch" />
          <Site state={state} usage={usage} run={run} platform="kick" />
        </div>
        <p className="foot">Assistir a lives de forma automática pode contrariar as regras da Twitch e da Kick.</p>
      </div>
    </main>
  )
}

/** Um site inteiro: a conta, quem está na vez, a fila, os pontos e os canais. */
function Site({ state, usage, run, platform }: { state: State; usage: Usage; run: Run; platform: Platform }) {
  const [text, setText] = useState("")
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)

  const { lives } = state
  const farm: Farm = lives[platform]
  const name = TITLES[platform]

  const place = (one: string | null) => farm.channels.findIndex((channel) => channel.name === one)
  const stop = () => (setDragged(null), setOver(null))
  const drop = (event: DragEvent, to: string) => {
    event.preventDefault()
    if (dragged) void run(window.deck.placeChannel(platform, dragged, place(to)))
    stop()
  }
  const on = farm.signed && !lives.paused
  const now = farm.now.map((one) => farm.channels.find((channel) => channel.name === one)).filter((one) => one !== undefined)
  const waiting = farm.channels.filter((one) => one.live && !farm.now.includes(one.name))
  /** Quem descansa de uma falha não está na vez. */
  const queue = [...waiting.filter((one) => !one.resting), ...waiting.filter((one) => one.resting)]
  const away = farm.channels.filter((one) => !one.live)
  const online = now.length + waiting.length
  const free = on ? Math.max(0, farm.most - now.length) : 0

  const list = { platform, on: on && farm.most > 0, exchange: lives.exchange, run }
  return (
    <Panel
      id={`farm-${platform}`}
      icon={platform}
      title={name}
      note={`${online} online`}
      side={farm.signed ? (
        <>
          <Choice label="Lives ao mesmo tempo" value={String(farm.most)} options={[0, 1, 2, 3, 4].map((one) => ({ id: String(one), label: one === 0 ? "Nenhuma live" : one === 1 ? "1 live por vez" : `${one} lives por vez` }))} pick={(most) => void run(window.deck.setMost(platform, Number(most)))} />
          <button title={`Sair da conta da ${name}`} onClick={() => void run(window.deck.signOut(platform))}>Sair</button>
        </>
      ) : (
        <button className="paper" onClick={() => void run(window.deck.signIn(platform))}>Entrar na {name}</button>
      )}
    >
      {farm.problem && (
        <p className="strip warn">
          {farm.problem}
          {/Entre de novo/.test(farm.problem) && <button onClick={() => void run(window.deck.signIn(platform))}>Entrar de novo</button>}
        </p>
      )}
      {!farm.signed ? <p className="empty-text">Entre na sua conta para juntar pontos.</p>
        : lives.paused ? <p className="empty-text">O farm está desligado.</p>
        : farm.most === 0 ? <p className="empty-text">Parado. Escolha quantas lives tocar por vez.</p>
        : free > 0 && !farm.problem && !queue.length && <p className="empty-text">{now.length ? "Há vaga livre. O próximo que ficar online entra sozinho." : "Ninguém online agora. O farm começa sozinho quando alguém entrar."}</p>}

      {now.length > 0 && (
        <ul className="lives-now first" aria-label="Assistindo agora">
          {now.map((one) => <li key={one.name}><Live {...list} one={one} place={null} next={queue.find((next) => !next.resting)} memory={usage.lives[`${platform}:${one.name}`]} /></li>)}
        </ul>
      )}
      {queue.length > 0 && (
        <>
          <p className="label">Próximos, quando uma live acabar</p>
          <ol className="lives-now queue" aria-label="Fila">
            {queue.map((one, index) => (
              <li
                key={one.name}
                className={`${dragged === one.name ? "dragged" : ""}${dragged && over === one.name && dragged !== one.name ? (place(dragged) < place(one.name) ? " after" : " before") : ""}`}
                draggable
                title="Arraste para mudar a ordem"
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move"
                  setDragged(one.name)
                }}
                onDragEnd={stop}
                onDragOver={(event) => {
                  if (!dragged) return
                  event.preventDefault()
                  setOver(one.name)
                }}
                onDrop={(event) => drop(event, one.name)}
              >
                <Live {...list} one={one} place={index + 1} />
              </li>
            ))}
          </ol>
        </>
      )}

      <div className="folds">
      <Fold title="Pontos" summary={`${points(farm.today.points)} hoje, ${points(farm.week.points)} em 7 dias`}>
        <History platform={platform} change={farm.today.points} titles={new Map(farm.channels.map((one) => [one.name, one.title]))} />
      </Fold>
      <Fold title="Fora do ar" summary={away.length === 1 ? "1 canal" : `${away.length} canais`}>
        {away.length > 0 && (
          <ul className="channels away">
            {away.map((one) => (
              <li key={one.name}>
                <Face one={one} off />
                <span className="text">
                  <span className="name">{one.title}</span>
                  {(one.live === null || one.partner === "waiting") && <span className="meta">{one.live === null ? describeChannel(one, { ...farm, paused: lives.paused }) : "Ainda sem bônus no PokeIdle"}</span>}
                  {one.error && one.live === null && <span className="meta why">{one.error}</span>}
                </span>
                <span className="figure">{one.points === null ? "" : points(one.points)}</span>
                <button className="bare" aria-label={`Remover ${one.name}`} title="Remover da lista" onClick={() => void run(window.deck.removeChannel(platform, one.name))}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
      </Fold>
      <Fold title="Adicionar canal" summary={farm.partners.total ? `${farm.partners.total} do PokeIdle já estão aqui` : ""}>
        <form
          className="adding"
          onSubmit={(event) => {
            event.preventDefault()
            if (!text.trim()) return
            void window.deck.addChannel(platform, text).then((problem) => {
              if (!problem) setText("")
              return run(Promise.resolve(problem))
            })
          }}
        >
          <input value={text} aria-label={`Canal da ${name}`} placeholder={`Nome do canal ou ${EXAMPLE[platform]}. Pode colar vários`} onChange={(event) => setText(event.target.value)} />
          <button type="submit" disabled={!text.trim()}>Adicionar</button>
        </form>
        {!farm.partners.synced && farm.partners.total > 0 && <small>A lista veio com o app. Para conferir se mudou, abra uma conta e clique em {name} no jogo.</small>}
      </Fold>
      </div>
    </Panel>
  )
}
