import { type DragEvent, useEffect, useRef, useState } from "react"
import { stage } from "../../shared/grid"
import type { Bonus, Channel, Exchange, Farm, Platform, State, Usage } from "../../shared/types"
import type { Run } from "./App"
import { useSize } from "./Cells"
import { History } from "./History"
import { Face } from "./Face"
import { Icon } from "./Icon"
import { below, describeChannel, duration, megabytes, points, TITLES } from "./words"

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

/** "7.388 assistindo. Título da live", com o que o site contar. */
const showing = (one: Channel) => [one.viewers ? `${points(one.viewers)} assistindo` : "", one.topic ?? ""].filter(Boolean).join(". ")

/** Quem está sendo farmado: o que a live mostra, há quanto tempo e quanto já rendeu. */
function Tile({ one, platform, next, memory, run }: { one: Channel; platform: Platform; next: Channel | undefined; memory: number | undefined; run: Run }) {
  const open = () => void run(window.deck.showChannel(platform, one.name))
  return (
    <article className="tile" aria-label={one.title}>
      <button className="shot" title="Abrir canal" aria-label={`Ver a live de ${one.title}`} onClick={open}>
        {one.frame ? <img src={one.frame} alt="" draggable={false} /> : <Face one={one} />}
        {one.watching && one.height && <span>{one.height}p</span>}
      </button>
      <div className="text">
        <span className="title">
          <strong className="name">{one.title}</strong>
          <small title="Memória desta live">{megabytes(memory)}</small>
        </span>
        <span className={one.error && !one.watching ? "meta why" : "meta"} title={one.topic ?? undefined}>{one.watching ? (showing(one) || "Farmando pontos") : (one.error ?? "Abrindo a live...")}</span>
        <dl>
          <div><dt>Farmando há</dt><dd>{one.since ? duration(Date.now() - one.since) : "..."}</dd></div>
          <div><dt>Nesta live</dt><dd>+{points(one.gained)}</dd></div>
          <div><dt>Saldo</dt><dd>{one.points === null ? "..." : points(one.points)}</dd></div>
        </dl>
        <span className="acts">
          <button onClick={open}>Abrir canal</button>
          <button disabled={!next} title={next ? `Entra ${next.title}, e ${one.title} vai para o fim da fila` : "Ninguém na fila para entrar no lugar"} onClick={() => void run(window.deck.passChannel(platform, one.name))}>Passar a vez</button>
        </span>
      </div>
    </article>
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
        <header>
          <h1 ref={title} tabIndex={-1}>Farm</h1>
          <p>{[on && now ? `Farmando ${now} de ${online} streamers online.` : online === 1 ? "1 streamer online." : `${online || "Nenhum"} streamer${online > 1 ? "s" : ""} online.`, today ? `${points(today)} pontos hoje.` : ""].filter(Boolean).join(" ")}</p>
          <label className="master">
            {on ? "Ligado" : "Desligado"}
            <input type="checkbox" role="switch" aria-label="Farm" checked={on} onChange={() => void run(window.deck.farm(!on))} />
          </label>
        </header>
        <div className="sites">
          <Site state={state} usage={usage} run={run} platform="twitch" />
          <Site state={state} usage={usage} run={run} platform="kick" />
        </div>
        <footer>
          <small>Assistir a lives de forma automática pode contrariar as regras da Twitch e da Kick.</small>
        </footer>
      </div>
    </main>
  )
}

/** Um site inteiro: a conta, quem está na vez, a fila, os pontos e os canais. */
function Site({ state, usage, run, platform }: { state: State; usage: Usage; run: Run; platform: Platform }) {
  const [text, setText] = useState("")
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  /** Um site embaixo do outro: a lista comprida do primeiro esconderia o segundo. */
  const [open, setOpen] = useState(() => matchMedia("(min-width: 1280px)").matches)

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
  const known = farm.channels.some((one) => one.packs?.length)

  const remove = (one: Channel) => (
    <button className="bare" aria-label={`Remover ${one.name}`} title="Remover da lista" onClick={() => void run(window.deck.removeChannel(platform, one.name))}>
      <Icon name="close" />
    </button>
  )
  const balance = (one: Channel) => (
    <span className="figure" title={one.readAt ? `Saldo lido: ${new Date(one.readAt).toLocaleString("pt-BR", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : undefined}>
      <span>{one.points === null ? "" : points(one.points)}</span>
      <small>{one.today ? `+${points(one.today)} hoje` : ""}</small>
    </span>
  )
  const about = (one: Channel) => [describeChannel(one, { ...farm, paused: lives.paused }), one.viewers ? `${points(one.viewers)} assistindo` : "", one.partner === "waiting" ? "ainda sem bônus no PokeIdle" : ""].filter(Boolean).join(", ")

  return (
    <section className="site" id={`farm-${platform}`} aria-label={name}>
        <header className="site-head">
          <h2><Icon name={platform} />{name}</h2>
          {farm.partners.total > 0 && <span>{farm.partners.live} de {farm.partners.total} streamers do PokeIdle online</span>}
          {farm.signed ? (
            <span className="account-state">
              <i className="sign open" />
              Conectada
              <button onClick={() => void run(window.deck.signOut(platform))}>Sair</button>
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

        <div className="farming">
          <header>
            <h3>{now.length ? `Farmando ${now.length} de ${online}` : "Farmando agora"}</h3>
            <span>Lives ao mesmo tempo</span>
            <div className="sizes" role="group" aria-label="Lives ao mesmo tempo" title="Sem som e na menor qualidade. Cada uma ocupa cerca de 500 MB.">
              {[0, 1, 2, 3, 4].map((one) => <button key={one} aria-pressed={farm.most === one} title={one ? `Assistir a até ${one}` : `Não assistir na ${name}`} onClick={() => void run(window.deck.setMost(platform, one))}>{one || "Nenhuma"}</button>)}
            </div>
          </header>
          {!farm.signed ? (
            <p className="vacant">Entre na sua conta da {name} para juntar pontos.{online > 0 && ` ${online === 1 ? "Há 1 streamer online" : `Há ${online} streamers online`} agora.`}</p>
          ) : lives.paused ? (
            <p className="vacant">O farm está desligado.<button onClick={() => void run(window.deck.farm(true))}>Ligar</button></p>
          ) : farm.most === 0 ? (
            <p className="vacant">Nenhuma live da {name} foi liberada. Escolha de 1 a 4 acima.</p>
          ) : (
            <div className={now.length + Math.min(free, 1) > 1 ? "tiles" : "tiles single"}>
              {now.map((one) => <Tile key={one.name} one={one} platform={platform} next={queue.find((next) => !next.resting)} memory={usage.lives[`${platform}:${one.name}`]} run={run} />)}
              {free > 0 && !farm.problem && <p className="vacant">{free === 1 ? "1 vaga livre." : `${free} vagas livres.`} {now.length ? "O próximo que ficar online entra sozinho." : "Ninguém da lista está online. O farm começa sozinho quando alguém entrar."}</p>}
            </div>
          )}
        </div>

        {queue.length > 0 && (
          <div className="part">
            <h3>Próximos da fila<span>{on ? "Quando uma live acaba, entra o número 1" : ""}</span></h3>
            <ol className="channels queue">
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
                  <b className="turn-number">{one.resting ? "" : index + 1}</b>
                  <Face one={one} />
                  <span className="text">
                    <span className="name">{one.title}</span>
                    <span className="meta" title={one.topic ?? undefined}>{one.resting || !on ? about(one) : showing(one) || about(one)}</span>
                    {one.error && <span className="meta why">{one.error}</span>}
                  </span>
                  <Goal one={one} exchange={lives.exchangeable ? lives.exchange : undefined} />
                  {balance(one)}
                  <button disabled={!on || !farm.most} title={on ? "Entra agora, no lugar do último que entrou" : "Ligue o farm primeiro"} onClick={() => void run(window.deck.farmNow(platform, one.name))}>Farmar agora</button>
                  <button className="bare" aria-label="Abrir canal" title="Abrir canal" onClick={() => void run(window.deck.showChannel(platform, one.name))}><Icon name="eye" /></button>
                  {remove(one)}
                </li>
              ))}
            </ol>
          </div>
        )}

        <History platform={platform} change={farm.today.points} titles={new Map(farm.channels.map((one) => [one.name, one.title]))} />
        {platform === "kick" && known && lives.exchangeable && <Exchanger exchange={lives.exchange} hours={lives.hours} run={run} />}

        <div className="part everyone">
          <h3>Todos os canais</h3>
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
          {farm.channels.length === 0 && <p className="hint">Nenhum canal ainda. Adicione um, ou ligue Seguir os streamers do PokeIdle em Ajustes.</p>}
          {away.length > 0 && (
            <>
              <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
                <Icon name="next" />
                Fora do ar
                <span>{away.length}</span>
              </button>
              {open && (
                <ul className="channels away">
                  {away.map((one) => (
                    <li key={one.name}>
                      <Face one={one} />
                      <span className="text">
                        <span className="name">{one.title}</span>
                        {(one.live === null || one.partner === "waiting") && <span className="meta">{one.live === null ? describeChannel(one, { ...farm, paused: lives.paused }) : "Ainda sem bônus no PokeIdle"}</span>}
                        {one.error && one.live === null && <span className="meta why">{one.error}</span>}
                      </span>
                      {balance(one)}
                      {remove(one)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {!farm.partners.synced && farm.partners.total > 0 && <small className="from">A lista veio com o app. Para conferir se mudou, abra uma conta e clique em {name} no jogo.</small>}
        </div>
    </section>
  )
}
