import { useEffect, useState } from "react"
import { clock, type Day, group, type Happening, headline, sentence, type Span } from "../../shared/day"
import type { AccountView, Platform } from "../../shared/types"
import { Welcome } from "./Cells"
import { Face } from "./Face"
import { Icon } from "./Icon"
import type { Shared } from "./Sidebar"
import { Head, Panel } from "./ui"
import { ago, describe, duration, lapse, megabytes, percent, points, TITLES } from "./words"

const SITES = ["twitch", "kick"] as const
/** Os canais que mais tocaram no dia. O resto está na tela Farm. */
const TOP = 5
const MINUTE = 60_000
const many = (count: number, one: string, more: string) => `${points(count)} ${count === 1 ? one : more}`
const total = (spans: Span[]) => spans.reduce((sum, one) => sum + one.to - one.from, 0)

/** O dia escolhido. Hoje se atualiza sozinho. */
function useDay(back: number, change: string): Day | undefined {
  const [day, setDay] = useState<Day>()
  useEffect(() => {
    let alive = true
    const read = () => void window.deck.day(back).then((next) => alive && setDay(next))
    read()
    const timer = back === 0 ? setInterval(read, 5000) : undefined
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [back, change])
  return day
}

/** Uma conta no dia. `one` é como ela está agora, e só existe se o dia for hoje. */
function Card({ name, one, day, spans, falls, memory, open }: { name: string; one?: AccountView; day: Day; spans: Span[]; falls: Happening[]; memory?: number; open?(): void }) {
  const at = (time: number) => `${(Math.max(0, Math.min(1, (time - day.start) / (day.end - day.start))) * 100).toFixed(2)}%`
  const wide = (from: number, to: number) => `${(((Math.min(to, day.end) - from) / (day.end - day.start)) * 100).toFixed(2)}%`
  const since = spans.at(-1)
  const played = total(spans)
  const status = !one ? `${duration(played)} no dia` : one.status === "open" ? (since ? `Rodando há ${lapse(Math.max(0, day.now! - since.from))}` : "Rodando") : one.status === "error" ? (one.error ?? "Com problema") : describe(one)
  const inside = (
    <>
      {one && (
        <span className={one.status === "loading" || (one.status === "open" && !one.photo) ? "pic waiting" : "pic"}>
          {one.photo && one.status === "open" ? <img src={one.photo} alt="" title={one.photoAt ? `Imagem de ${ago(one.photoAt)}` : undefined} /> : one.status !== "open" && <span>{describe(one)}</span>}
        </span>
      )}
      <span className="pair-line">
        <span className="who">{one && <i className={`sign ${one.status}`} />}<span className="name">{name}</span></span>
        <span>{one?.status === "open" ? megabytes(memory) : ""}</span>
      </span>
      <span className="pair-line">
        <span className={one?.status === "error" ? "name bad" : "name"}>{status}</span>
        {/* Sem quedas, o cartão não diz nada: a frase do alto já conta. */}
        {falls.length > 0 && <span className="bad">{many(falls.length, "queda", "quedas")}</span>}
      </span>
      {/* O dia inteiro numa barra: claro rodou, amarelo caiu. */}
      <span className="strip-day" aria-hidden="true" title={`${duration(played)} de jogo ${day.now === null ? "no dia" : "hoje"}`}>
        {spans.map((one) => <i key={one.from} style={{ left: at(one.from), width: wide(one.from, one.to) }} />)}
        {falls.map((one) => <i key={one.at} className="fall" style={{ left: at(one.at), width: wide(one.at, one.back ?? one.ended ?? day.now ?? one.at) }} />)}
      </span>
      <span className="hours" aria-hidden="true"><span>0h</span><span>12h</span><span>24h</span></span>
    </>
  )
  return open ? <button className="card" aria-label={`Abrir ${name}, ${describe(one!)}`} onClick={open}>{inside}</button> : <div className="card">{inside}</div>
}

/** O que um site rendeu no dia, e com quais canais. */
function SiteDay({ platform, state, day }: { platform: Platform; state: Shared["state"]; day: Day }) {
  const farm = state.lives[platform]
  const gain = day.gains[platform]
  const time = new Map<string, number>()
  for (const one of day.lanes.find((lane) => lane.key === platform)?.spans ?? []) time.set(one.label, (time.get(one.label) ?? 0) + one.to - one.from)
  const live = new Set(day.now === null ? [] : farm.now)
  for (const name of live) if (!time.has(name)) time.set(name, 0)
  const all = [...time].sort((a, b) => Number(live.has(b[0])) - Number(live.has(a[0])) || b[1] - a[1])
  return (
    <div className="site-day" role="group" aria-label={TITLES[platform]}>
      <div className="line">
        <span className="text">
          <h3><Icon name={platform} />{TITLES[platform]}</h3>
          <small>{gain.watched >= MINUTE ? `${duration(gain.watched)} de live` : farm.signed ? "Nenhuma live assistida" : "Conta não vinculada"}</small>
        </span>
        <span className="gain">
          <b>{points(gain.points)} {gain.points === 1 ? "ponto" : "pontos"}</b>
          <small>{gain.chests ? many(gain.chests, "baú", "baús") : ""}</small>
        </span>
      </div>
      <ul>
        {all.slice(0, TOP).map(([name, spent]) => {
          const one = farm.channels.find((channel) => channel.name === name)
          return (
            <li key={name}>
              {one ? <Face one={one} little /> : <span className="face little" aria-hidden="true">{name[0]?.toUpperCase()}</span>}
              <span className="name">{one?.title ?? name}</span>
              {live.has(name) && <span className="on-now"><i className="sign open" />agora</span>}
              <small>{duration(spent)}</small>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function Today({ state, usage, run, add, show, farm }: Shared & { farm(): void }) {
  const [back, setBack] = useState(0)
  const { accounts, lives } = state
  const day = useDay(back, accounts.map((one) => one.id + one.status + one.name).join())

  if (!accounts.length && !lives.twitch.signed && !lives.kick.signed) return <Welcome add={add} compact={state.settings.compact} />
  if (!day) return null

  const now = day.now
  const { title, text } = headline(day, accounts, lives.twitch.problem ?? lives.kick.problem)
  const spans = (key: string) => day.lanes.find((lane) => lane.key === key)?.spans ?? []
  const falls = (key: string) => day.events.filter((one) => one.kind === "fall" && one.lane === key)
  const shown = accounts.filter((one) => now !== null || spans(`account:${one.id}`).length)
  // Os baús já estão somados no Farm: aqui ficam só as coisas que pedem atenção.
  const rows = group(day.events.filter((one) => one.kind !== "chest"))

  return (
    <main className="page today">
      <div>
        <Head title={title} text={text}>
          <div className="date" role="group" aria-label="Dia">
            <button aria-label="Dia anterior" title="Dia anterior" disabled={back >= day.oldest} onClick={() => setBack(back + 1)}><Icon name="back" /></button>
            <span>{new Date(day.start).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
            <button aria-label="Próximo dia" title="Próximo dia" disabled={back === 0} onClick={() => setBack(back - 1)}><Icon name="next" /></button>
          </div>
        </Head>

        {state.update.updated && (
          <section className="news" aria-label="Novidades">
            <div>
              <h2>Novidades da versão {state.update.updated.version}</h2>
              <ul>{state.update.updated.notes.map((one) => <li key={one}>{one}</li>)}</ul>
            </div>
            <button onClick={() => void run(window.deck.update("seen"))}>Entendi</button>
          </section>
        )}

        {(shown.length > 0 || now !== null) && (
          <div className="cards">
            {shown.map((one) => <Card key={one.id} name={one.name} {...(now === null ? {} : { one, open: () => show(one.id), memory: usage.accounts[one.id] })} day={day} spans={spans(`account:${one.id}`)} falls={falls(`account:${one.id}`)} />)}
            {now !== null && accounts.length < 4 && <button className="card new" onClick={add}><Icon name="plus" />Adicionar conta</button>}
          </div>
        )}

        <div className="pair">
          <Panel title="Farm" note={now === null ? "nesse dia" : "hoje"} side={now !== null && <button onClick={farm}>Abrir o Farm</button>}>
            <div className="site-days">{SITES.map((platform) => <SiteDay key={platform} platform={platform} state={state} day={day} />)}</div>
          </Panel>
          <Panel title="O que aconteceu" side={now !== null && usage.total > 0 && <span className="note-text">O app usa {megabytes(usage.total)}{usage.processor === null ? "" : ` e ${percent(usage.processor)} do processador`}</span>}>
            <div className="events" role="list">
              {rows.map((row) => {
                const [one] = row.events
                const { strong, text } = sentence(row, now)
                return (
                  <div key={`${one.at}${one.kind}${one.who}`} role="listitem" className="event">
                    <time dateTime={new Date(one.at).toISOString()}>{clock(one.at)}</time>
                    <i className={one.kind === "fall" || one.kind === "call" ? "alert" : undefined} />
                    <p><strong>{strong}</strong> {text}</p>
                  </div>
                )
              })}
              {!rows.length && <p className="empty-text">{now === null ? "Nada fora do normal nesse dia." : "Nada fora do normal até agora."}</p>}
            </div>
          </Panel>
        </div>
      </div>
    </main>
  )
}
