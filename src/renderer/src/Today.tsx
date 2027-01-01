import { useEffect, useRef, useState } from "react"
import { clock, type Day, group, headline, lasted, type Lane, sentence, stack } from "../../shared/day"
import type { AccountView, Platform } from "../../shared/types"
import { Welcome } from "./Cells"
import { Icon } from "./Icon"
import type { Shared } from "./Sidebar"
import { ago, describe, megabytes, percent, points, TITLES } from "./words"

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21]
const HOUR = 3_600_000

const Star = () => (
  <svg className="star-shape" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 .8C8.600 5 11 7.400 15.200 8 11 8.600 8.600 11 8 15.200 7.400 11 5 8.600.8 8 5 7.400 7.400 5 8 .8z" />
  </svg>
)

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

function Screen({ one, open }: { one: AccountView; open(): void }) {
  return (
    <button className="screen" aria-label={`Abrir ${one.name}, ${describe(one)}`} onClick={open}>
      <span className={one.status === "loading" || (one.status === "open" && !one.photo) ? "pic waiting" : "pic"}>
        {one.photo && one.status === "open" ? <img src={one.photo} alt="" /> : one.status !== "open" && <span>{one.status === "error" ? one.error : describe(one)}</span>}
      </span>
      <span className="caption">
        <i className={`sign ${one.status}`} />
        <span className="name">{one.name}</span>
        <small>{one.photo && one.photoAt ? ago(one.photoAt) : ""}</small>
      </span>
    </button>
  )
}

export function Today({ state, usage, run, add, show }: Shared) {
  const [back, setBack] = useState(0)
  /** A faixa escolhida, e o momento destacado. */
  const [picked, setPicked] = useState<string | null>(null)
  const [hot, setHot] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const { accounts, lives } = state
  const day = useDay(back, accounts.map((one) => one.id + one.status + one.name).join())

  useEffect(() => {
    if (hot !== null) list.current?.querySelector(".hot")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }, [hot])

  if (!accounts.length && !lives.twitch.signed && !lives.kick.signed) return <Welcome add={add} compact={state.settings.compact} />
  if (!day) return null

  const now = day.now
  const farmed = (["twitch", "kick"] as const).flatMap((key) => lives[key].now.map((name) => lives[key].channels.find((one) => one.name === name)?.title ?? name))
  const farming = farmed.length && day.now !== null ? ` Farmando ${new Intl.ListFormat("pt-BR").format([...new Set(farmed)])}.` : ""
  const { title, text } = headline(day, accounts, lives.twitch.problem ?? lives.kick.problem)
  const found = (key: string) => day.lanes.find((lane) => lane.key === key)
  const own: Lane[] = accounts.map((one) => ({ key: `account:${one.id}`, name: one.name, spans: found(`account:${one.id}`)?.spans ?? [] }))
  const gone = day.lanes.filter((lane) => lane.key.startsWith("account:") && !own.some((one) => one.key === lane.key))
  const sites = (["twitch", "kick"] as const).filter((key) => lives[key].signed || found(key)).map((key): Lane => ({ key, name: TITLES[key], spans: found(key)?.spans ?? [] }))
  const lanes = [...own, ...gone, ...sites].filter((lane) => now !== null || lane.spans.length)
  const at = (time: number) => `${(Math.max(0, Math.min(1, (time - day.start) / (day.end - day.start))) * 100).toFixed(3)}%`
  const wide = (from: number, to: number) => `${(((to - from) / (day.end - day.start)) * 100).toFixed(3)}%`
  const rows = group(day.events.filter((one) => !picked || one.lane === picked))
  const named = lanes.find((lane) => lane.key === picked)
  const move = (step: number) => (setBack(back + step), setPicked(null), setHot(null))
  const gained = day.gains.twitch.points + day.gains.kick.points
  const isSite = (key: string): key is Platform => key === "twitch" || key === "kick"

  return (
    <main className="page" onKeyDown={(event) => event.key === "Escape" && setPicked(null)}>
      <div>
        <header className="head">
          <div>
            <h1>{title}</h1>
            <p>{text}{farming}</p>
          </div>
          <div className="date" role="group" aria-label="Dia">
            <button aria-label="Dia anterior" title="Dia anterior" disabled={back >= day.oldest} onClick={() => move(1)}><Icon name="back" /></button>
            <span>{new Date(day.start).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
            <button aria-label="Próximo dia" title="Próximo dia" disabled={back === 0} onClick={() => move(-1)}><Icon name="next" /></button>
          </div>
        </header>

        {state.update.updated && (
          <section className="news" aria-label="Novidades">
            <h2>O que mudou na versão {state.update.updated.version}</h2>
            <ul>{state.update.updated.notes.map((one) => <li key={one}>{one}</li>)}</ul>
            <button onClick={() => void run(window.deck.update("seen"))}>Entendi</button>
          </section>
        )}

        {back === 0 && (
          <div className="screens">
            {accounts.map((one) => <Screen key={one.id} one={one} open={() => show(one.id)} />)}
            {accounts.length < 4 && (
              <button className="screen adding-one" onClick={add}>
                <span className="pic"><Icon name="plus" /></span>
                <span className="caption">Adicionar conta</span>
              </button>
            )}
          </div>
        )}

        {lanes.length > 0 && (
          <div className={picked ? "lanes picking" : "lanes"}>
            <div className="axis" aria-hidden="true">
              <div>{HOURS.filter((hour) => now === null || Math.abs(day.start + hour * HOUR - now) > 1.8 * HOUR).map((hour) => <i key={hour} style={{ left: at(day.start + hour * HOUR) }}>{hour}h</i>)}</div>
            </div>
            {lanes.map((lane) => {
              const site = isSite(lane.key)
              const account = accounts.find((one) => `account:${one.id}` === lane.key)
              const chests = day.events.filter((one) => one.kind === "chest" && one.lane === lane.key)
              const falls = day.events.filter((one) => one.kind === "fall" && one.lane === lane.key)
              const levels = site ? stack(lane.spans) : [lane.spans]
              const height = site ? Math.max(1, levels.length) * 24 + (chests.length ? 20 : 0) + 8 : 32
              const played = lane.spans.reduce((sum, one) => sum + one.to - one.from, 0)
              return (
                <div key={lane.key} className={picked === lane.key ? "lane picked" : "lane"} style={{ height }}>
                  <button className="who" aria-pressed={picked === lane.key} title="Mostrar só o que aconteceu aqui" onClick={() => (setPicked(picked === lane.key ? null : lane.key), setHot(null))}>
                    {site ? <Icon name={lane.key as Platform} /> : <i className={`sign ${now !== null && account ? account.status : "closed"}`} />}
                    <span className="name">{lane.name}</span>
                  </button>
                  <div className="track">
                    {levels.flatMap((spans, level) => spans.map((one) => (
                      <i key={`${one.label}${one.from}`} className={site ? "span watched" : "span"} style={{ left: at(one.from), width: wide(one.from, one.to), ...(site ? { top: 5 + level * 24 } : {}) }} title={`${one.label ? `${one.label}, ` : ""}${clock(one.from)} a ${clock(one.to)}`}>
                        {/* Uma faixa estreita demais mostraria só a primeira letra. */}
                        {(one.to - one.from) / (day.end - day.start) > 0.03 && one.label}
                      </i>
                    )))}
                    {falls.map((one) => <i key={one.at} className="fall" style={{ left: at(one.at), width: wide(one.at, Math.min(one.back ?? one.ended ?? now ?? one.at, day.end)) }} title={`Queda, ${clock(one.at)}`} />)}
                    {chests.map((one) => (
                      <button key={one.at} className={hot === one.at ? "star on" : "star"} style={{ left: at(one.at), top: 8 + Math.max(1, levels.length) * 24 }} title={`Baú no canal ${one.who}, ${clock(one.at)}`} tabIndex={-1} aria-label={`Baú no canal ${one.who}, ${clock(one.at)}`} onClick={() => setHot(hot === one.at ? null : one.at)}>
                        <Star />
                      </button>
                    ))}
                  </div>
                  <span className="figure">{isSite(lane.key) ? (day.gains[lane.key].points ? `+${points(day.gains[lane.key].points)} pontos` : "") : now === null ? lasted(played) : account?.status === "open" ? megabytes(usage.accounts[account.id]) : ""}</span>
                </div>
              )
            })}
            {now !== null && <div className="now" style={{ left: `calc(var(--who) + (100% - var(--who) - var(--figure)) * ${((now - day.start) / (day.end - day.start)).toFixed(5)})` }}><b>{clock(now)}</b></div>}
            <div className="sum">
              <span>{now !== null && usage.total > 0 && `O app inteiro usa ${megabytes(usage.total)}${usage.processor === null ? "" : ` e ${percent(usage.processor)} do processador`}`}</span>
              <span>{gained > 0 && `${points(gained)} pontos no dia`}</span>
            </div>
          </div>
        )}

        <div className="happened">
          <h2>O que aconteceu{named ? ` ${named.key === "twitch" ? "na Twitch" : named.key === "kick" ? "na Kick" : `com ${named.name}`}` : ""}</h2>
          {picked && <button onClick={() => setPicked(null)}>Mostrar tudo</button>}
        </div>
        <div ref={list} className="events" role="list">
          {rows.map((row) => {
            const [one] = row.events
            const { strong, text } = sentence(row, now)
            return (
              <div key={`${one.at}${one.kind}${one.who}`} role="listitem" className={row.events.some((event) => event.at === hot) ? "event hot" : "event"}>
                <time dateTime={new Date(one.at).toISOString()}>{clock(one.at)}</time>
                <span className="mark">{one.kind === "chest" ? <Star /> : <i className={one.kind === "fall" || one.kind === "call" ? "alert" : "plain"} />}</span>
                <p><strong>{strong}</strong> {text}</p>
              </div>
            )
          })}
          {!rows.length && <p className="nothing">{picked ? "Nada fora do normal por aqui." : "Nada para mostrar nesse dia."}</p>}
        </div>
      </div>
    </main>
  )
}
