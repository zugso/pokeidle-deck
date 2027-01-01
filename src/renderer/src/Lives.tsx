import { type DragEvent, useEffect, useRef, useState } from "react"
import { stage } from "../../shared/grid"
import type { Bonus, Channel, Exchange, Farm, Platform, State, Usage } from "../../shared/types"
import type { Run } from "./App"
import { useSize } from "./Cells"
import { History } from "./History"
import { Icon } from "./Icon"
import { below, describeChannel, megabytes, points, TITLES } from "./words"

const EXAMPLE = { twitch: "twitch.tv/canal", kick: "kick.com/canal" }
const BONUS: Record<Bonus, string> = { xp: "+15% de XP", capture: "+15% de captura", shiny: "+15% de chance de shiny" }
const HOURS = [1, 3, 5, 10, 15, 24]
/** Com mais canais fora do ar do que isto, eles começam recolhidos. */
const MANY = 6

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

/** Uma escolha no meio da frase. A lista abre com o visual do app, por cima de tudo. */
function Choice({ label, value, options, pick }: { label: string; value: string; options: { id: string; label: string }[]; pick(id: string): void }) {
  const open = async (button: HTMLElement) => {
    const id = await window.deck.choose(label, ...below(button), options, value)
    if (id && id !== value) pick(id)
  }
  return (
    <button type="button" className="choice" aria-haspopup="menu" aria-label={`${label}: ${options.find((one) => one.id === value)?.label ?? value}`} onClick={(event) => void open(event.currentTarget)}>
      {options.find((one) => one.id === value)?.label ?? value}
      <Icon name="open" />
    </button>
  )
}

/** A troca de pontos por bônus, como uma frase com as escolhas dentro. */
function Exchanger({ exchange, hours, run }: { exchange: Exchange; hours: number; run: Run }) {
  const set = (change: Partial<Exchange>) => void run(window.deck.setExchange(change))
  const [keep, setKeep] = useState(String(exchange.keep))
  useEffect(() => setKeep(String(exchange.keep)), [exchange.keep])
  const save = () => set({ keep: Number(keep.replace(/\D/g, "")) || 0 })
  return (
    <section className="exchange">
      <label className="turn">
        <h2>Bônus do PokeIdle</h2>
        <input type="checkbox" role="switch" aria-label="Trocar pontos por bônus do PokeIdle" checked={exchange.on} onChange={(event) => set({ on: event.target.checked })} />
      </label>
      <p className={exchange.on ? "phrase" : "phrase off"}>
        Quando a live acaba, trocar os pontos por{" "}
        <Choice label="Qual bônus" value={exchange.kind} options={(Object.keys(BONUS) as Bonus[]).map((id) => ({ id, label: BONUS[id] }))} pick={(kind) => set({ kind: kind as Bonus })} />
        , guardando{" "}
        <input aria-label="Pontos para guardar em cada canal" inputMode="numeric" value={keep} onChange={(event) => setKeep(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === "Enter" && save()} />{" "}
        pontos em cada canal e no máximo{" "}
        <Choice label="Limite por dia" value={String(exchange.hours)} options={[...new Set([...HOURS, exchange.hours])].sort((a, b) => a - b).map((one) => ({ id: String(one), label: `${one} h` }))} pick={(hours) => set({ hours: Number(hours) })} />{" "}
        de bônus por dia.
      </p>
      <small>
        {hours ? `Hoje: ${hours} h de bônus. ` : ""}O app faz um resgate grande em vez de vários pequenos. Para o bônus chegar, vincule a sua Kick dentro do jogo.
      </small>
    </section>
  )
}

/** Quanto falta para a próxima hora do bônus escolhido. */
function Goal({ one, exchange }: { one: Channel; exchange: Exchange | undefined }) {
  if (!exchange?.on) return <span />
  const cost = one.packs?.filter((pack) => pack.kind === exchange.kind).sort((a, b) => a.cost - b.cost)[0]?.cost
  if (!cost) return <span />
  const have = Math.max(0, (one.points ?? 0) - exchange.keep)
  const ready = Math.floor(have / cost)
  return (
    <span className="goal">
      <i className="bar"><i style={{ width: `${Math.min(100, (have / cost) * 100)}%` }} /></i>
      <small>{ready ? (one.live ? `${ready} h ao acabar a live` : `${ready} h para trocar`) : `faltam ${points(cost - have)} para 1 h`}</small>
    </span>
  )
}

const Face = ({ one }: { one: Channel }) => {
  const [broken, setBroken] = useState(false)
  return (
    <span className={`face${one.live ? " live" : ""}`} aria-hidden="true">
      {one.photo && !broken ? <img src={one.photo} alt="" draggable={false} onError={() => setBroken(true)} /> : one.title[0]?.toUpperCase()}
      {one.watching && <i className="sign open" />}
      {one.error && one.live && !one.watching && <i className="sign error" />}
    </span>
  )
}

export function LivesPage({ state, usage, run, platform }: { state: State; usage: Usage; run: Run; platform: Platform }) {
  const title = useRef<HTMLHeadingElement>(null)
  const [text, setText] = useState("")
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  /** `null`: a pessoa ainda não escolheu se quer ver quem está fora do ar. */
  const [rest, setRest] = useState<boolean | null>(null)
  useEffect(() => title.current?.focus(), [platform])

  const { lives } = state
  const farm: Farm = lives[platform]
  const name = TITLES[platform]
  if (lives.shown?.platform === platform) return <Shown state={state} run={run} platform={platform} name={lives.shown.name} />

  const place = (one: string | null) => farm.channels.findIndex((channel) => channel.name === one)
  const stop = () => (setDragged(null), setOver(null))
  const drop = (event: DragEvent, to: string) => {
    event.preventDefault()
    if (dragged) void run(window.deck.placeChannel(platform, dragged, place(to)))
    stop()
  }
  const here = farm.channels.filter((one) => one.live !== false)
  const away = farm.channels.filter((one) => one.live === false)
  const open = rest ?? away.length <= MANY
  const known = farm.channels.some((one) => one.packs?.length)

  const row = (one: Channel) => (
    <li
      key={one.name}
      className={`${dragged === one.name ? "dragged" : ""}${dragged && over === one.name && dragged !== one.name ? (place(dragged) < place(one.name) ? " after" : " before") : ""}`}
      draggable
      title="Arraste para mudar a prioridade"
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
      <Face one={one} />
      <span className="text">
        <span className="name">{one.title}</span>
        <span className="meta">{describeChannel(one, { ...farm, paused: lives.paused })}{one.watching ? `${one.height ? ` em ${one.height}p` : ""}${usage.lives[`${platform}:${one.name}`] ? `, ${megabytes(usage.lives[`${platform}:${one.name}`])}` : ""}` : ""}{one.partner === "waiting" ? ", ainda sem bônus no PokeIdle" : ""}</span>
        {one.error && one.live !== false && !one.watching && <span className="meta why">{one.error}</span>}
      </span>
      <Goal one={one} exchange={lives.exchangeable ? lives.exchange : undefined} />
      <span className="figure" title={one.readAt ? `Saldo lido: ${new Date(one.readAt).toLocaleString("pt-BR", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : undefined}>
        <span>{one.points === null ? "" : points(one.points)}</span>
        <small>{one.today ? `+${points(one.today)} hoje` : ""}</small>
      </span>
      <button onClick={() => void run(window.deck.showChannel(platform, one.name))}>Abrir canal</button>
      <button className="bare" aria-label={`Remover ${one.name}`} title="Remover da lista" onClick={() => void run(window.deck.removeChannel(platform, one.name))}>
        <Icon name="close" />
      </button>
    </li>
  )

  return (
    <main className="page lives">
      <div>
        <header>
          <h1 ref={title} tabIndex={-1}>{name}</h1>
          {farm.signed ? (
            <span className="account-state">
              <i className="sign open" />
              Conta conectada
              <button onClick={() => void run(window.deck.signOut(platform))}>Sair da conta</button>
            </span>
          ) : (
            <button className="paper" onClick={() => void run(window.deck.signIn(platform))}>Entrar na {name}</button>
          )}
        </header>

        {farm.problem && (
          <p className="strip warn">
            {farm.problem}
            {/Entre de novo/.test(farm.problem) && <button onClick={() => void run(window.deck.signIn(platform))}>Entrar de novo</button>}
          </p>
        )}
        {lives.paused && farm.signed && (
          <p className="strip">
            O farm está desligado.
            <button onClick={() => void run(window.deck.farm(true))}>Ligar</button>
          </p>
        )}

        <div className="together">
          <span>Lives ao mesmo tempo</span>
          <div className="sizes" role="group" aria-label="Lives ao mesmo tempo">
            {[0, 1, 2, 3, 4].map((one) => <button key={one} aria-pressed={farm.most === one} title={one ? `Assistir a até ${one}` : `Não assistir na ${name}`} onClick={() => void run(window.deck.setMost(platform, one))}>{one || "Nenhuma"}</button>)}
          </div>
          <small>Sem som e na menor qualidade. Cada uma ocupa cerca de 500 MB.</small>
        </div>

        <History platform={platform} change={farm.today.points} titles={new Map(farm.channels.map((one) => [one.name, one.title]))} />
        {platform === "kick" && known && lives.exchangeable && <Exchanger exchange={lives.exchange} hours={lives.hours} run={run} />}

        <section>
          <h2>Canais, em ordem de prioridade{farm.partners.total > 0 && <span>{farm.partners.live} de {farm.partners.total} streamers do PokeIdle online</span>}</h2>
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
            <button type="submit" disabled={!text.trim()}>Adicionar canal</button>
          </form>
          {!farm.partners.synced && state.settings.syncChannels && (
            <p className="hint">Para trazer {farm.partners.total ? "a lista completa" : "os streamers do PokeIdle"}, abra uma conta e clique em {name} no jogo, uma vez. O app copia a lista e cuida do resto.</p>
          )}
          {farm.channels.length === 0 && <p className="hint">Nenhum canal ainda. O app assiste aos primeiros da lista que estiverem ao vivo e troca sozinho quando uma live acaba.</p>}
          {here.length > 0 && <ul className="channels">{here.map(row)}</ul>}
          {away.length > 0 && (
            <>
              <button className="fold" aria-expanded={open} onClick={() => setRest(!open)}>
                <Icon name="next" />
                Fora do ar
                <span>{away.length}</span>
              </button>
              {open && <ul className="channels">{away.map(row)}</ul>}
            </>
          )}
        </section>
        <footer>
          <small>Assistir a lives de forma automática pode contrariar as regras da {name}.</small>
        </footer>
      </div>
    </main>
  )
}
