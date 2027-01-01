import { useEffect, useState } from "react"
import { clock, type Day, group, type Happening, headline, sentence, type Span } from "../../shared/day"
import type { AccountView, Platform } from "../../shared/types"
import { Welcome } from "./Cells"
import { Face } from "./Face"
import { Icon } from "./Icon"
import type { Shared } from "./Sidebar"
import { ago, describe, duration, megabytes, percent, points, TITLES } from "./words"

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

/** O dia de uma conta numa barra: claro rodou, amarelo caiu. */
function Strip({ day, spans, falls }: { day: Day; spans: Span[]; falls: Happening[] }) {
  const at = (time: number) => `${(Math.max(0, Math.min(1, (time - day.start) / (day.end - day.start))) * 100).toFixed(2)}%`
  const wide = (from: number, to: number) => `${(((Math.min(to, day.end) - from) / (day.end - day.start)) * 100).toFixed(2)}%`
  return (
    <span className="strip-day" aria-hidden="true">
      <span>
        {spans.map((one) => <i key={one.from} style={{ left: at(one.from), width: wide(one.from, one.to) }} title={`Rodou de ${clock(one.from)} a ${clock(one.to)}`} />)}
        {falls.map((one) => <i key={one.at} className="fall" style={{ left: at(one.at), width: wide(one.at, one.back ?? one.ended ?? day.now ?? one.at) }} title={`Caiu às ${clock(one.at)}`} />)}
      </span>
      <small><b>0h</b><b>6h</b><b>12h</b><b>18h</b><b>24h</b></small>
    </span>
  )
}

/** Uma conta no dia. `one` é como ela está agora, e só existe se o dia for hoje. */
function Card({ name, one, day, spans, falls, memory, open }: { name: string; one?: AccountView; day: Day; spans: Span[]; falls: Happening[]; memory?: number; open?(): void }) {
  const played = total(spans)
  const since = spans.at(-1)
  const status = !one ? "" : one.status === "open" ? (since ? `Rodando há ${duration(Math.max(0, day.now! - since.from))}` : "Rodando") : one.status === "error" ? (one.error ?? "Com problema") : describe(one)
  const inside = (
    <>
      {one && (
        <span className={one.status === "loading" || (one.status === "open" && !one.photo) ? "pic waiting" : "pic"}>
          {one.photo && one.status === "open" ? <img src={one.photo} alt="" title={one.photoAt ? `Imagem de ${ago(one.photoAt)}` : undefined} /> : one.status !== "open" && <span>{describe(one)}</span>}
        </span>
      )}
      <span className="card-name">
        {one && <i className={`sign ${one.status}`} />}
        <span className="name">{name}</span>
        <small>{one?.status === "open" ? megabytes(memory) : ""}</small>
      </span>
      {status && <span className={one!.status === "error" ? "card-status bad" : "card-status"}>{status}</span>}
      <Strip day={day} spans={spans} falls={falls} />
      <span className="card-sum">
        <span>{played >= MINUTE ? `${duration(played)} ${day.now === null ? "no dia" : "hoje"}` : "Não rodou"}</span>
        <span className={falls.length ? "bad" : undefined}>{falls.length ? many(falls.length, "queda", "quedas") : "Sem quedas"}</span>
      </span>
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
      <h3><Icon name={platform} />{TITLES[platform]}<b>{gain.points ? `+${points(gain.points)}` : "0"}<small>{gain.points === 1 ? "ponto" : "pontos"}</small></b></h3>
      <p>{[gain.watched >= MINUTE ? `${duration(gain.watched)} de live` : "", gain.chests ? many(gain.chests, "baú", "baús") : ""].filter(Boolean).join(", ") || (farm.signed ? day.now === null ? "Nada nesse dia." : "Nada ainda." : "Conta não vinculada.")}</p>
      <ul>
        {all.slice(0, TOP).map(([name, spent]) => {
          const one = farm.channels.find((channel) => channel.name === name)
          return (
            <li key={name}>
              {one ? <Face one={one} bare /> : <span className="face bare-face" aria-hidden="true">{name[0]?.toUpperCase()}</span>}
              <span className="name">{one?.title ?? name}</span>
              {live.has(name) && <span className="on-now"><i className="sign open" />agora</span>}
              <small>{duration(spent)}</small>
            </li>
          )
        })}
      </ul>
      {all.length > TOP && <p>E mais {many(all.length - TOP, "canal", "canais")}.</p>}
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
        <header className="head">
          <div>
            <h1>{title}</h1>
            <p>{text}</p>
          </div>
          <div className="date" role="group" aria-label="Dia">
            <button aria-label="Dia anterior" title="Dia anterior" disabled={back >= day.oldest} onClick={() => setBack(back + 1)}><Icon name="back" /></button>
            <span>{new Date(day.start).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
            <button aria-label="Próximo dia" title="Próximo dia" disabled={back === 0} onClick={() => setBack(back - 1)}><Icon name="next" /></button>
          </div>
        </header>

        {state.update.updated && (
          <section className="news" aria-label="Novidades">
            <h2>O que mudou na versão {state.update.updated.version}</h2>
            <ul>{state.update.updated.notes.map((one) => <li key={one}>{one}</li>)}</ul>
            <button onClick={() => void run(window.deck.update("seen"))}>Entendi</button>
          </section>
        )}

        {(shown.length > 0 || now !== null) && (
          <section>
            <h2>Contas{now !== null && usage.total > 0 && <span>O app inteiro usa {megabytes(usage.total)}{usage.processor === null ? "" : ` e ${percent(usage.processor)} do processador`}</span>}</h2>
            <div className="cards">
              {shown.map((one) => <Card key={one.id} name={one.name} {...(now === null ? {} : { one, open: () => show(one.id), memory: usage.accounts[one.id] })} day={day} spans={spans(`account:${one.id}`)} falls={falls(`account:${one.id}`)} />)}
              {now !== null && accounts.length < 4 && <button className="card new" onClick={add}><Icon name="plus" />Adicionar conta</button>}
            </div>
          </section>
        )}

        <div className="below">
          <section>
            <h2>Farm{now !== null && <button onClick={farm}>Abrir o Farm</button>}</h2>
            <div className="site-days">{SITES.map((platform) => <SiteDay key={platform} platform={platform} state={state} day={day} />)}</div>
          </section>
          <section>
            <h2>O que aconteceu</h2>
            <div className="events" role="list">
              {rows.map((row) => {
                const [one] = row.events
                const { strong, text } = sentence(row, now)
                return (
                  <div key={`${one.at}${one.kind}${one.who}`} role="listitem" className="event">
                    <time dateTime={new Date(one.at).toISOString()}>{clock(one.at)}</time>
                    <i className={one.kind === "fall" || one.kind === "call" ? "alert" : "plain"} />
                    <p><strong>{strong}</strong> {text}</p>
                  </div>
                )
              })}
              {!rows.length && <p className="nothing">{now === null ? "Nada fora do normal nesse dia." : "Nada fora do normal até agora."}</p>}
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}
