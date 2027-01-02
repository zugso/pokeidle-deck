import { type FormEvent, useEffect, useRef, useState } from "react"
import type { Asked, Quote, Sale, Species, State } from "../../shared/types"
import type { Run } from "./App"
import { Icon } from "./Icon"
import { Head, Panel, Switch } from "./ui"
import { points } from "./words"

type Form = { name: string; shiny: boolean; level: string; nota: string; iv: string; power: string; quality: string }
const BLANK: Form = { name: "", shiny: false, level: "", nota: "", iv: "", power: "", quality: "" }
const RANGES = ["level", "nota", "iv", "quality"] as const

const decimal = (text: string) => {
  const clean = text.trim().replace(",", ".")
  return clean === "" ? NaN : Number(clean)
}
const short = (value: number) => Number(value.toFixed(2)).toLocaleString("pt-BR")
const gems = (value: number) => value.toLocaleString("pt-BR")
const percent = (value: number) => `${Math.round(value * 100)}%`
const day = (at: string) => at.slice(0, 10).split("-").reverse().join("/")
const when = (at: string) => {
  const [date, time] = at.split(" ")
  return `${date.split("-").reverse().join("/")}${time ? ` ${time}` : ""}`
}

function SaleRow({ one }: { one: Sale }) {
  return (
    <li>
      <span className="text">
        <span className="name">{one.name}{one.shiny ? " shiny" : ""}</span>
        <small>{when(one.at)} · Nv {short(one.level)} · Nota {short(one.nota)} · IV {short(one.iv)} · P {short(one.power)} · Qual. {short(one.quality)}</small>
      </span>
      <b>{gems(one.price)}</b>
    </li>
  )
}

export function PricesPage({ state, run }: { state: State; run: Run }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const { prices } = state
  const [species, setSpecies] = useState<Species>()
  const [form, setForm] = useState<Form>(BLANK)
  const [quote, setQuote] = useState<Quote>()
  const [asked, setAsked] = useState<Asked>()
  const [problem, setProblem] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setQuote(undefined)
    setAsked(undefined)
    setProblem("")
    if (!prices.sales) return setSpecies(undefined)
    let alive = true
    void window.deck.species().then((next) => alive && setSpecies(next)).catch(() => {})
    return () => {
      alive = false
    }
  }, [prices.sales])

  const set = (key: keyof Form, value: string | boolean) => setForm((one) => ({ ...one, [key]: value }))
  const hint = (key: (typeof RANGES)[number]) => {
    if (!species) return ""
    const [low, high] = species.ranges[key]
    return `${short(low)} a ${short(high)}`
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!species) return
    const name = form.name.trim()
    if (!species.names.includes(name)) return setProblem("Escolha uma espécie que aparece nas planilhas.")
    const values = { level: decimal(form.level), nota: decimal(form.nota), iv: decimal(form.iv), power: decimal(form.power), quality: decimal(form.quality) }
    if (Object.values(values).some((one) => !Number.isFinite(one) || one <= 0)) return setProblem("Preencha nível, nota, IV, potência e qualidade com números maiores que zero.")
    const one: Asked = { name, shiny: form.shiny, ...values }
    setProblem("")
    setBusy(true)
    const found = await window.deck.quote(one).catch(() => null)
    setBusy(false)
    if (!found) {
      setQuote(undefined)
      setAsked(undefined)
      setProblem(
        prices.step === "learning" || prices.step === "ready" ? "O preço ainda está sendo calculado. Tente de novo em alguns segundos."
          : prices.step === "failed" ? "Não foi possível calcular com estas vendas. Confira os registros em Ajustes."
          : prices.step === "few" ? `Faltam vendas para calcular: ${points(prices.sales)} de ${points(prices.enough)}.`
          : "Importe planilhas de preços primeiro.",
      )
      return
    }
    setQuote(found)
    setAsked(one)
  }

  const ready = prices.step === "ready" && !!species
  return (
    <main className="page prices">
      <div>
        <Head title="Preços" focus={title} text="Quanto vale cada Pokémon nas vendas que você exportou do jogo.">
          <button className="paper" onClick={() => void run(window.deck.importPrices())}>
            <Icon name="tag" />
            Importar planilhas
          </button>
        </Head>

        <Panel title="Planilhas" icon="tag" note={prices.sales ? `${points(prices.sales)} vendas` : "Nenhuma ainda"}>
          <div className="price-status">
            {prices.step === "empty" && (
              <p>
                No jogo, abra a Tabela de preços, escolha Pokémon e Gemas e exporte. As planilhas baixadas pelas contas entram aqui sozinhas, ou você pode escolher os arquivos pelo botão acima. Só o que você exporta é guardado: os nicks ficam de fora.
              </p>
            )}
            {prices.step === "few" && (
              <>
                <p>Faltam {points(prices.enough - prices.sales)} vendas para o preço aparecer. Importe mais planilhas exportadas do jogo.</p>
                <div className="meter" role="progressbar" aria-label="Vendas importadas" aria-valuemin={0} aria-valuemax={prices.enough} aria-valuenow={prices.sales}>
                  <i style={{ width: `${Math.min(100, (prices.sales / prices.enough) * 100)}%` }} />
                </div>
                <small>{points(prices.sales)} de {points(prices.enough)} vendas</small>
              </>
            )}
            {prices.step === "learning" && <p>Aprendendo com {points(prices.sales)} vendas. O preço aparece quando o cálculo terminar, e continua daqui se o app fechar.</p>}
            {prices.step === "ready" && (
              <>
                <p>{points(prices.sales)} vendas de {day(prices.from ?? "")} a {day(prices.to ?? "")}. Tudo fica só neste computador.</p>
                {prices.hit !== null && <p>O preço sugerido ficou a até 25% do que foi pago em {percent(prices.hit)} das vendas mais novas.</p>}
              </>
            )}
            {prices.step === "failed" && <p className="problem">O cálculo não terminou. Tente importar mais planilhas, ou confira os registros em Ajustes.</p>}
          </div>
        </Panel>

        <div className="pair">
          <Panel title="Quanto vale?" icon="tag" note={ready ? "Em gemas" : undefined}>
            {!ready || !species ? (
              <p className="empty-text">
                {prices.step === "empty" ? "Importe uma planilha para começar."
                  : prices.step === "few" ? `O preço aparece depois de ${points(prices.enough)} vendas.`
                  : prices.step === "learning" ? "Calculando com as vendas importadas..."
                  : prices.step === "failed" ? "O cálculo falhou. Importe mais planilhas para tentar de novo."
                  : "Carregando as espécies..."}
              </p>
            ) : (
              <form className="price-form" onSubmit={(event) => void submit(event)}>
                <label className="name-field">
                  Pokémon
                  <input list="price-species" aria-label="Pokémon" placeholder="Comece a digitar" autoComplete="off" value={form.name} onChange={(event) => set("name", event.target.value)} />
                </label>
                <datalist id="price-species">
                  {species.names.map((name) => <option key={name} value={name} />)}
                </datalist>
                <label className="shiny-field">
                  Shiny
                  <Switch label="Shiny" on={form.shiny} turn={(on) => set("shiny", on)} />
                </label>
                <label>
                  Nível
                  <input aria-label="Nível" inputMode="decimal" placeholder={hint("level")} value={form.level} onChange={(event) => set("level", event.target.value)} />
                </label>
                <label>
                  Nota
                  <input aria-label="Nota" inputMode="decimal" placeholder={hint("nota")} value={form.nota} onChange={(event) => set("nota", event.target.value)} />
                </label>
                <label>
                  IV total
                  <input aria-label="IV total" inputMode="decimal" placeholder={hint("iv")} value={form.iv} onChange={(event) => set("iv", event.target.value)} />
                </label>
                <label>
                  Potência
                  <input aria-label="Potência" inputMode="decimal" placeholder="1 a 5" value={form.power} onChange={(event) => set("power", event.target.value)} />
                </label>
                <label>
                  Qualidade
                  <input aria-label="Qualidade" inputMode="decimal" placeholder={hint("quality")} value={form.quality} onChange={(event) => set("quality", event.target.value)} />
                </label>
                <div className="actions">
                  <button type="submit" className="paper" disabled={busy}>{busy ? "Calculando..." : "Calcular preço"}</button>
                  <small>Segue as vendas em gemas das planilhas. Não pede nada ao jogo.</small>
                  {problem && <p className="problem" role="alert">{problem}</p>}
                </div>
              </form>
            )}
          </Panel>

          <Panel title="Resposta" icon="check" note={asked ? `${asked.name}${asked.shiny ? " shiny" : ""}` : undefined}>
            {quote && asked ? (
              <div className="quote">
                <div className="price">
                  <b>{gems(quote.price)}</b>
                  <span>gemas</span>
                </div>
                <p>Entre <strong>{gems(quote.low)}</strong> e <strong>{gems(quote.high)}</strong> gemas em 7 de cada 10 vendas parecidas.</p>
                <p className="hint">Chance de o preço ficar a até 25% do que alguém paga: {percent(quote.chance)}.</p>
                <p className="hint">{quote.same === 0 ? "Nenhuma venda igual nas planilhas." : `${points(quote.same)} ${quote.same === 1 ? "venda igual" : "vendas iguais"} nas planilhas.`}</p>
                {quote.similar.length > 0 && (
                  <>
                    <p className="label">Vendas parecidas</p>
                    <ul className="sales">{quote.similar.map((one, index) => <SaleRow key={`${one.at}-${index}`} one={one} />)}</ul>
                  </>
                )}
              </div>
            ) : (
              <p className="empty-text">Preencha os dados do Pokémon para ver o preço sugerido.</p>
            )}
          </Panel>
        </div>
      </div>
    </main>
  )
}
