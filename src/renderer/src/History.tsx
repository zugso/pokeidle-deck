import { type KeyboardEvent, useEffect, useState } from "react"
import type { Platform, Report } from "../../shared/types"
import { duration, points } from "./words"

const RANGES = [7, 30, 90] as const

/** O alto do gráfico: um número redondo logo acima do maior dia. */
export function ceiling(most: number): number {
  if (most <= 0) return 100
  const step = 10 ** Math.floor(Math.log10(most))
  return [1, 2, 2.5, 5, 10].map((one) => one * step).find((one) => one >= most)!
}

const date = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00`).toLocaleDateString("pt-BR", options)
const many = (count: number, one: string, more: string) => `${points(count)} ${count === 1 ? one : more}`

/** Os pontos de cada dia. Passar o mouse, ou usar as setas, mostra o dia na linha de cima. */
export function History({ platform, change, titles }: { platform: Platform; change: number; titles: Map<string, string> }) {
  const named = (name: string) => titles.get(name) ?? name
  const [range, setRange] = useState<(typeof RANGES)[number]>(30)
  const [report, setReport] = useState<Report>()
  const [picked, setPicked] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    void window.deck.report(platform, range).then((next) => alive && setReport(next))
    return () => void (alive = false)
  }, [platform, range, change])
  if (!report) return <section className="history" />

  const { days, channels } = report
  const total = days.reduce((sum, one) => sum + one.points, 0)
  const active = days.filter((one) => one.points > 0)
  const best = days.reduce((one, other) => (other.points > one.points ? other : one))
  const top = ceiling(best.points)
  const day = picked === null ? null : days[picked]
  const details = (one: Report["days"][number]) => [many(one.points, "ponto", "pontos"), one.chests ? many(one.chests, "baú", "baús") : "", one.watched >= 60_000 ? `${duration(one.watched)} de live` : ""].filter(Boolean).join(", ")
  const move = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    setPicked(Math.max(0, Math.min(days.length - 1, (picked ?? (step > 0 ? -1 : days.length)) + step)))
  }
  // Poucas datas no eixo, e sempre a de hoje.
  const every = range === 7 ? 1 : range === 30 ? 7 : 21
  const marked = days.map((_, index) => (days.length - 1 - index) % every === 0)

  return (
    <section className="history">
      <header>
        <p aria-live="polite">
          {day ? (
            <><strong>{date(day.day, { weekday: "long", day: "numeric", month: "long" })}</strong> {details(day)}{day.top && day.top.points < day.points ? `. Mais em ${named(day.top.name)}` : day.top ? ` em ${named(day.top.name)}` : ""}</>
          ) : total ? (
            <><strong>{many(total, "ponto", "pontos")} em {range} dias</strong> Média de {points(total / active.length)} por dia com ganho. O melhor foi {date(best.day, { day: "numeric", month: "long" })}, com {points(best.points)}.</>
          ) : (
            <><strong>Nenhum ponto em {range} dias</strong> Os ganhos aparecem aqui assim que o farm render.</>
          )}
        </p>
        <div className="sizes" role="group" aria-label="Período">
          {RANGES.map((one) => <button key={one} aria-pressed={range === one} onClick={() => (setRange(one), setPicked(null))}>{one} dias</button>)}
        </div>
      </header>
      {/* Sem nenhum ponto, um gráfico vazio só ocuparia a tela. */}
      {total > 0 && (
      <div className="plot" role="img" tabIndex={0} aria-label={`Pontos por dia, últimos ${range} dias. Use as setas para ver cada dia.`} onKeyDown={move} onBlur={() => setPicked(null)} onMouseLeave={() => setPicked(null)}>
        {[1, 0.5].map((part) => <i key={part} className="line" style={{ bottom: `${part * 100}%` }}><span>{points(top * part)}</span></i>)}
        <div className={`bars of${range}`}>
          {days.map((one, index) => (
            <span key={one.day} className={picked === index ? "slot on" : "slot"} onMouseEnter={() => setPicked(index)}>
              <i style={{ height: `${(one.points / top) * 100}%` }} />
              {marked[index] && <b>{index === days.length - 1 ? "hoje" : date(one.day, { day: "numeric", month: "numeric" })}</b>}
            </span>
          ))}
        </div>
      </div>
      )}
      {channels.length > 1 && <p className="ranking">Mais renderam: {channels.slice(0, 5).map((one, index) => <span key={one.name}>{index > 0 && ", "}<strong>{named(one.name)}</strong> {points(one.points)}</span>)}</p>}
      <table className="hidden">
        <caption>Pontos por dia</caption>
        <tbody>{active.map((one) => <tr key={one.day}><th scope="row">{date(one.day, { day: "numeric", month: "long" })}</th><td>{details(one)}</td></tr>)}</tbody>
      </table>
    </section>
  )
}
