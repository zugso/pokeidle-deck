import { type ReactNode, useEffect, useRef, useState } from "react"
import { especiePorNome, LISTA_FICHA, NOMES_ESPECIES, type Especie } from "../../shared/catalogo"
import type { MercadoVendas } from "../../shared/types"
import { lerFicha } from "../../shared/precificar/ficha"
import { MOEDAS, precoPeloMercado, type FaixaDePreco, type Moeda, type ResultadoMercado } from "../../shared/precificar/mercado"
import { ehMega, potencialDoPokemon } from "../../shared/precificar/potencial"
import { NOME_DO_STAT, STATS_SHINY, precoShiny, type NomeStat } from "../../shared/precificar/tabela-shiny"
import { Head } from "./ui"
import { comSinal, curto, diaMes, k, nota3, num, porcento, vendas } from "./formato"

type Formulario = {
  ficha: string
  especie: string
  shiny: boolean
  nivel: string
  potencia: string
  qualidade: string
  ivs: Record<NomeStat, string>
  nota: string
  nef: string
  meta: boolean
  raro: boolean
  bonusRaro: string
}

const IVS_VAZIOS: Record<NomeStat, string> = { hp: "", atk: "", def: "", spAtk: "", spDef: "", speed: "" }
const INICIAL: Formulario = { ficha: "", especie: "", shiny: true, nivel: "", potencia: "", qualidade: "", ivs: { ...IVS_VAZIOS }, nota: "", nef: "", meta: false, raro: false, bonusRaro: "" }
/** O que está preenchido continua ao trocar de tela e voltar. Fica fora do componente por isso. */
let guardado: Formulario = INICIAL

const decimal = (texto: string): number | null => {
  const limpo = texto.trim().replace(",", ".")
  if (!limpo) return null
  const n = Number(limpo)
  return Number.isFinite(n) ? n : null
}
const virgula = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","))

/** A nota digitada: 7,5 é a nota; 7500 já está na escala da tabela dos Shiny. */
function notaNaEscalaDaTabela(texto: string): number | null {
  const n = decimal(texto)
  if (n == null || n <= 0) return null
  return n <= 10 ? Math.round(n * 1000) : Math.round(n)
}

function ivsCompletos(form: Formulario): Record<NomeStat, number> | null {
  const ivs = {} as Record<NomeStat, number>
  for (const stat of STATS_SHINY) {
    const n = decimal(form.ivs[stat])
    if (n == null || n < 1 || n > 32) return null
    ivs[stat] = n
  }
  return ivs
}

// As vendas do Mercado: um arquivo por espécie, baixado uma vez e guardado por 6 h, como no site.
// Fica fora do componente para sobreviver à troca de tela.
type PedidoMercado = { carregando: true } | { dados: MercadoVendas; em: number } | { erro: string }
const VALIDADE_MS = 6 * 3600_000
/** A lista sai uma vez por dia: dois dias sem venda nova é atualização que não veio. */
const ATRASO_MS = 2 * 86_400_000
const mercado = new Map<string, PedidoMercado>()
const ouvintes = new Set<() => void>()
const avisarMercado = () => {
  for (const one of ouvintes) one()
}
function pedirMercado(nome: string, forcar = false) {
  const guardado = mercado.get(nome)
  if (!forcar && guardado && (!("dados" in guardado) || Date.now() - guardado.em <= VALIDADE_MS)) return
  mercado.set(nome, { carregando: true })
  avisarMercado()
  void window.deck.mercado(nome).then((res) => {
    mercado.set(nome, res.ok ? { dados: res.dados, em: Date.now() } : { erro: res.erro })
    avisarMercado()
  })
}

type Alvo = {
  nota: number | null
  digitada?: boolean
  nivel: number | null
  potencia?: number | null
  qualidade?: number | null
  iv?: number | null
}

/**
 * O que comparar: a nota digitada; senão, a calculada, que só sai certa com os IVs, a potência e a qualidade (sem
 * elas, P1 e qualidade 1,00 dariam outra nota); senão, as características que houver.
 */
function oQueComparar(form: Formulario, especie: Especie): Alvo {
  const nivel = decimal(form.nivel)
  const nivelValido = nivel != null && nivel > 0 ? nivel : null
  const digitada = notaNaEscalaDaTabela(form.nota)
  if (digitada != null) return { nota: digitada / 1000, digitada: true, nivel: nivelValido }
  const ivs = ivsCompletos(form)
  const potencia = decimal(form.potencia)
  const qualidade = decimal(form.qualidade)
  if (ivs && potencia != null && qualidade != null) {
    return { nota: potencialDoPokemon(especie, { ivs, qualidade, potencia, shiny: false }).notaAtual, nivel: nivelValido }
  }
  return {
    nota: null,
    nivel: nivelValido,
    potencia,
    qualidade,
    iv: ivs ? STATS_SHINY.reduce((soma, stat) => soma + ivs[stat], 0) : null,
  }
}

function textoDoModo(r: ResultadoMercado, alvo: Alvo): ReactNode {
  const total = `entre as ${vendas(r.vendasEspecie)} da espécie`
  const nivel = r.faixaNivel ? `nível de ${num(r.faixaNivel[0])} a ${num(r.faixaNivel[1])}` : ""
  const inicio =
    alvo.nota != null ? (
      <>
        Nota <b>{nota3(alvo.nota)}</b>
        {alvo.digitada ? ", digitada" : ""}
        {alvo.nivel != null ? (
          <>
            , nível <b>{num(alvo.nivel)}</b>
          </>
        ) : null}
        .{" "}
      </>
    ) : alvo.nivel != null ? (
      <>
        Nível <b>{num(alvo.nivel)}</b>.{" "}
      </>
    ) : null
  if (r.modo === "nota") {
    return (
      <>
        {inicio}Comparado com <b>{vendas(r.comparaveis.length)}</b> de nota parecida ({porcento(r.janela ?? 0)}){nivel ? ` e ${nivel}` : ""}, {total}.
      </>
    )
  }
  if (r.modo === "caracteristicas") {
    return (
      <>
        {inicio}Sem a nota, comparado com <b>{vendas(r.comparaveis.length)}</b> de {alvo.potencia != null ? `mesma potência (P${alvo.potencia}), ` : ""}qualidade e IVs parecidos{nivel ? ` e ${nivel}` : ""}, {total}.
      </>
    )
  }
  if (r.modo === "nivel") {
    return (
      <>
        {inicio}
        {alvo.nota != null ? "Poucas vendas com nota parecida nesse nível: comparado" : "Comparado"} com <b>{vendas(r.comparaveis.length)}</b> de {nivel}, {total}.
      </>
    )
  }
  const mediana = r.notaMedianaEspecie != null ? <> (nota mediana {nota3(r.notaMedianaEspecie)})</> : null
  const porque = alvo.nota != null || alvo.nivel != null ? "Poucas vendas parecidas: comparado" : "Comparado"
  return (
    <>
      {inicio}
      {porque} com todas as <b>{vendas(r.vendasEspecie)}</b> da espécie{mediana}.{alvo.nota == null ? " Cole a ficha para comparar pela nota." : ""}
    </>
  )
}

/** Até 3, os preços; mais que isso, quantos ficaram abaixo e acima, para a lista não tomar o cartão. */
function foraDaCurva(f: FaixaDePreco): string {
  const n = f.nOutliers ?? 0
  const outliers = f.outliers ?? []
  if (!n) return ""
  if (n <= 3) {
    return `${n === 1 ? "1 venda fora da curva ficou" : `${n} vendas fora da curva ficaram`} de fora: ${outliers.map((o) => curto(o.unit)).join(", ")}.`
  }
  const mediana = f.mediana ?? 0
  const baixas = outliers.filter((o) => o.unit < mediana)
  const altas = outliers.filter((o) => o.unit > mediana)
  const partes = [
    baixas.length ? `${vendas(baixas.length)} até ${curto(baixas.at(-1)!.unit)}` : "",
    altas.length ? `${vendas(altas.length)} a partir de ${curto(altas[0]!.unit)}` : "",
  ].filter(Boolean)
  return `Fora da curva e fora da conta: ${partes.join(" e ")}.`
}

const NOME_DA_MOEDA: Record<Moeda, { titulo: string; unidade: string }> = {
  ouro: { titulo: "Em ouro", unidade: "de ouro" },
  gema: { titulo: "Em gemas", unidade: "gemas" },
}

function CartaoDaMoeda({ moeda, f }: { moeda: Moeda; f: FaixaDePreco }) {
  const { titulo, unidade } = NOME_DA_MOEDA[moeda]
  const poucas = f.n < 5
  const [menor, maior] = f.faixa ?? [0, 0]
  const mediana = f.mediana ?? 0
  return (
    <div className="prec-cartao prec-preco">
      <small>
        {titulo} · mediana de {vendas(f.n)}
      </small>
      <div className="prec-total" title={`${num(mediana)} ${unidade}`}>
        <b>{curto(mediana)}</b>
        <span>{unidade}</span>
      </div>
      <p className="prec-faixa">
        Faixa de <b>{curto(menor)}</b> a <b>{curto(maior)}</b>{" "}
        <span>({poucas ? "a menor e a maior venda: com menos de 5, nenhuma sai como fora da curva" : "a metade do meio das vendas"})</span>
      </p>
      {f.nOutliers ? <p className="prec-fora">{foraDaCurva(f)}</p> : null}
    </div>
  )
}

function saidaShiny(form: Formulario, especie: Especie): ReactNode {
  const ivs = ivsCompletos(form)
  const potencia = decimal(form.potencia)
  const qualidade = decimal(form.qualidade)
  const pot = potencialDoPokemon(especie, { ivs, qualidade: qualidade ?? 1, potencia: potencia ?? 1, shiny: true })
  const digitada = notaNaEscalaDaTabela(form.nef)
  const nef = digitada ?? pot.nef
  if (nef == null) {
    return (
      <div className="prec-vazio">
        Preencha os <b>6 IVs</b> (ou cole a ficha) para calcular a nota na evolução final, ou digite a nota se já souber.
      </div>
    )
  }
  const bonus = form.raro ? Math.max(0, (decimal(form.bonusRaro) ?? 0) * 1000) : 0
  const preco = precoShiny({
    nef,
    ivs,
    nivel: decimal(form.nivel) ?? 0,
    mega: ehMega(especie),
    estagiosAbaixo: pot.estagiosAbaixo,
    meta: form.meta,
    raro: bonus,
  })
  const origem =
    digitada != null ? (
      <>
        Nota na evolução final <b>{nota3(nef / 1000)}</b>, digitada.
      </>
    ) : (
      <>
        Nota agora <b>{nota3(pot.notaAtual)}</b> · na evolução final <b>{nota3(pot.notaFinal)}</b>
        {pot.forma !== especie.nome ? `, como ${pot.forma}` : ""}.
      </>
    )
  const semPotencia =
    potencia == null || qualidade == null ? (
      <p className="prec-alerta">Sem potência ou qualidade, a nota usa P1 e qualidade 1,00. Cole a ficha para a conta certa.</p>
    ) : null
  const opcoes =
    pot.opcoes.length > 1 && digitada == null ? (
      <details className="prec-opcoes">
        <summary>De onde veio a nota na evolução final</summary>
        <ul>
          {pot.opcoes.map((o) => (
            <li key={o.nome}>
              {o.nome}: <b>{nota3(o.nota)}</b>
              {o.passos ? ` · ${o.passos} evoluç${o.passos === 1 ? "ão" : "ões"} daqui` : ""}
            </li>
          ))}
        </ul>
      </details>
    ) : null
  return (
    <>
      <header className="prec-cabecalho">
        <h2>✨ {especie.nome}</h2>
        <p className="prec-modo">{origem}</p>
      </header>
      {semPotencia}
      <div className="prec-cartao prec-preco">
        <small>Preço sugerido</small>
        <div className="prec-total" title={`${num(preco.total)} gemas`}>
          <b>{k(preco.total)}</b>
          <span>gemas</span>
        </div>
        <p className="prec-faixa">
          Faixa de <b>{k(preco.faixa.min)}</b> a <b>{k(preco.faixa.max)}</b>{" "}
          <span>(±{k(preco.flutuacao)}, a maior flutuação da tabela que vale para ele)</span>
        </p>
      </div>
      <div className="prec-tabela">
        <table>
          <thead>
            <tr>
              <th>Item da tabela</th>
              <th>Por quê</th>
              <th className="prec-num">Gemas</th>
            </tr>
          </thead>
          <tbody>
            {preco.linhas.map((l) => (
              <tr key={l.rotulo}>
                <td>{l.rotulo}</td>
                <td>{l.detalhe}</td>
                <td className={l.gemas < 0 ? "prec-num prec-menos" : "prec-num"} title={`${num(l.gemas)} gemas`}>
                  {comSinal(l.gemas)}
                </td>
              </tr>
            ))}
            <tr className="prec-soma">
              <td>Total</td>
              <td></td>
              <td className="prec-num" title={`${num(preco.total)} gemas`}>
                {k(preco.total)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {opcoes}
      <p className="prec-rodape">
        Pela tabela de preço de Shiny da staff, em gemas (k = mil gemas). A conta é feita no seu computador, com os dados do jogo: não consulta o Mercado. O preço final quem decide é o mercado.
      </p>
    </>
  )
}

function saidaMercado(form: Formulario, especie: Especie, aoTentar: (nome: string) => void): ReactNode {
  const pedido = mercado.get(especie.nome)
  if (!pedido || "carregando" in pedido) {
    return (
      <div className="prec-vazio">
        Carregando as vendas de <b>{especie.nome}</b> no Mercado…
      </div>
    )
  }
  if ("erro" in pedido) {
    return (
      <div className="prec-aviso">
        {pedido.erro} Sem as vendas, não há com o que comparar.{" "}
        <button type="button" onClick={() => aoTentar(especie.nome)}>
          Tentar de novo
        </button>
      </div>
    )
  }
  const { dados } = pedido
  const atrasada =
    Date.now() - dados.ate > ATRASO_MS ? (
      <p className="prec-aviso">As vendas do Mercado vão só até {diaMes(dados.ate)}. A lista sai uma vez por dia, e a atualização atrasou.</p>
    ) : null
  if (!dados.vendas.length) {
    return (
      <>
        {atrasada}
        <div className="prec-vazio">
          Nenhuma venda de <b>{especie.nome}</b> (sem ser Shiny) no Mercado nos últimos {dados.dias} dias. Sem vendas, não há preço para comparar.
        </div>
      </>
    )
  }
  const alvo = oQueComparar(form, especie)
  const r = precoPeloMercado(dados.vendas, alvo)
  const cartoes = MOEDAS.filter((m) => r.moeda[m].n).map((m) => <CartaoDaMoeda key={m} moeda={m} f={r.moeda[m]} />)
  const recentes = r.comparaveis.slice(0, 10)
  const semNivel = alvo.nivel == null ? <p className="prec-alerta">Sem o nível, a comparação mistura vendas de todos os níveis, e o nível pesa muito no preço.</p> : null
  const ems = dados.vendas.map((v) => v.em)
  return (
    <>
      <header className="prec-cabecalho">
        <h2>{especie.nome}</h2>
        <p className="prec-modo">{textoDoModo(r, alvo)}</p>
      </header>
      {atrasada}
      {semNivel}
      <div className="prec-moedas">{cartoes}</div>
      <div className="prec-tabela">
        <table>
          <thead>
            <tr>
              <th>Quando</th>
              <th>Nota</th>
              <th>Nível</th>
              <th>Pot.</th>
              <th className="prec-num">Preço</th>
            </tr>
          </thead>
          <tbody>
            {recentes.map((v, i) => (
              <tr key={`${v.em}-${i}`}>
                <td>{diaMes(v.em)}</td>
                <td>{nota3(v.nota)}</td>
                <td>{v.nivel != null ? num(v.nivel) : "—"}</td>
                <td>{v.potencia != null ? `P${v.potencia}` : "—"}</td>
                <td className="prec-num" title={`${num(v.unit)} ${NOME_DA_MOEDA[v.moeda]?.unidade ?? ""}`}>
                  {curto(v.unit)} {v.moeda === "gema" ? "gemas" : "ouro"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.comparaveis.length > recentes.length ? (
        <p className="prec-mais">
          As {recentes.length} vendas parecidas mais recentes, de {num(r.comparaveis.length)}.
        </p>
      ) : null}
      <p className="prec-rodape">
        Pelas vendas da espécie no Mercado (as que a extensão /RMT registra): {vendas(dados.vendas.length)}, de {diaMes(Math.min(...ems))} a {diaMes(Math.max(...ems))}. A lista sai uma vez por dia, com até as {num(dados.limite)} vendas mais recentes de cada espécie nos últimos {dados.dias} dias, e a escolha das parecidas é feita no seu computador. O preço final quem decide é o mercado.
      </p>
    </>
  )
}

function conteudoSaida(form: Formulario, especie: Especie | undefined, aoTentar: (nome: string) => void): ReactNode {
  if (!especie) {
    const digitado = form.especie.trim()
    return (
      <div className="prec-vazio">
        {digitado ? (
          <>
            Não achei <b>{digitado}</b> no catálogo do jogo.
          </>
        ) : (
          "Cole a ficha ou escolha a espécie para ver o preço sugerido."
        )}
      </div>
    )
  }
  return form.shiny ? saidaShiny(form, especie) : saidaMercado(form, especie, aoTentar)
}

export function PrecificarPage() {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const [form, setFormState] = useState<Formulario>(guardado)
  const setForm = (update: (prev: Formulario) => Formulario) =>
    setFormState((prev) => {
      const next = update(prev)
      guardado = next
      return next
    })
  const [, setTick] = useState(0)

  useEffect(() => {
    const avisar = () => setTick((n) => n + 1)
    ouvintes.add(avisar)
    // Ao voltar para a tela, erros antigos podem ser tentados de novo, como no site.
    let limpou = false
    for (const [nome, pedido] of mercado) {
      if ("erro" in pedido) {
        mercado.delete(nome)
        limpou = true
      }
    }
    if (limpou) avisar()
    return () => {
      ouvintes.delete(avisar)
    }
  }, [])

  const especie = especiePorNome(form.especie)
  const nomeEspecie = !form.shiny ? especie?.nome : undefined
  useEffect(() => {
    if (nomeEspecie) pedirMercado(nomeEspecie)
  }, [nomeEspecie])

  const mudar = <K extends keyof Formulario>(chave: K, valor: Formulario[K]) => setForm((prev) => ({ ...prev, [chave]: valor }))
  const mudarIv = (stat: NomeStat, valor: string) => setForm((prev) => ({ ...prev, ivs: { ...prev.ivs, [stat]: valor } }))

  /** Lê a ficha colada e preenche espécie, Shiny, nível, potência, qualidade e IVs. */
  const lerFichaNoForm = (texto: string) => {
    setForm((prev) => {
      let next: Formulario = { ...prev, ficha: texto }
      if (!texto.trim()) return next
      const lida = lerFicha(texto, LISTA_FICHA)
      if (!lida.ok) return next
      next = {
        ...next,
        especie: lida.nome,
        shiny: !!lida.shiny,
        nivel: lida.nivel != null ? String(lida.nivel) : "",
        potencia: lida.potencia != null ? String(lida.potencia) : "",
        qualidade: virgula(lida.qualidade),
        ivs: lida.ivs
          ? { hp: String(lida.ivs.hp), atk: String(lida.ivs.atk), def: String(lida.ivs.def), spAtk: String(lida.ivs.spAtk), spDef: String(lida.ivs.spDef), speed: String(lida.ivs.speed) }
          : { ...IVS_VAZIOS },
      }
      return next
    })
  }

  const leitura = form.ficha.trim() ? lerFicha(form.ficha, LISTA_FICHA) : null
  const aviso = !leitura
    ? null
    : leitura.ok
      ? {
          className: "prec-ficha-aviso ok",
          text: `Lido: ${leitura.nome}${leitura.shiny ? " ✨" : ""}${leitura.nivel ? ` · Nv ${num(leitura.nivel)}` : ""}${leitura.potencia ? ` · P${leitura.potencia}` : ""}${leitura.ivs ? " · IVs" : " · sem IVs na ficha"}.`,
        }
      : { className: "prec-ficha-aviso erro", text: leitura.erro }

  const tentar = (nome: string) => pedirMercado(nome, true)

  return (
    <main className="page precificar">
      <div>
        <Head
          title="Precificar"
          focus={title}
          text="Cole a ficha do Pokémon e veja o preço sugerido. O Shiny sai pela tabela da staff, em gemas, com a conta linha por linha. O não Shiny sai pelas vendas parecidas do Mercado nos últimos 30 dias, em ouro e em gemas."
        />
        <div className="prec-layout">
          <section className="panel prec-form" aria-label="Dados do Pokémon">
            <div className="prec-campo">
              <label htmlFor="prec-ficha">
                Ficha do jogo <small>(cole do nome até "Stats-base"; preenche os campos abaixo)</small>
              </label>
              <textarea id="prec-ficha" aria-label="Ficha do jogo" placeholder="Cole a ficha do Pokémon." value={form.ficha} onChange={(event) => lerFichaNoForm(event.target.value)} />
              {aviso && <div className={aviso.className}>{aviso.text}</div>}
            </div>
            <div className="prec-campo">
              <label htmlFor="prec-especie">Espécie</label>
              <input id="prec-especie" list="prec-especies" placeholder="ex.: Larvitar" autoComplete="off" value={form.especie} onChange={(event) => mudar("especie", event.target.value)} />
              <datalist id="prec-especies">
                {NOMES_ESPECIES.map((nome) => (
                  <option key={nome} value={nome} />
                ))}
              </datalist>
            </div>
            <label className="prec-check">
              <input type="checkbox" checked={form.shiny} onChange={(event) => mudar("shiny", event.target.checked)} />
              Shiny ✨
            </label>
            <div className="prec-grade prec-grade-3">
              <div className="prec-campo">
                <label htmlFor="prec-nivel">Nível</label>
                <input id="prec-nivel" type="number" min="1" inputMode="numeric" value={form.nivel} onChange={(event) => mudar("nivel", event.target.value)} />
              </div>
              <div className="prec-campo">
                <label htmlFor="prec-potencia">Potência</label>
                <select id="prec-potencia" value={form.potencia} onChange={(event) => mudar("potencia", event.target.value)}>
                  <option value="">—</option>
                  {[1, 2, 3, 4, 5].map((p) => (
                    <option key={p} value={String(p)}>
                      P{p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="prec-campo">
                <label htmlFor="prec-qualidade">Qualidade</label>
                <input id="prec-qualidade" inputMode="decimal" placeholder="ex.: 1,20" value={form.qualidade} onChange={(event) => mudar("qualidade", event.target.value)} />
              </div>
            </div>
            <div className="prec-campo">
              <label>
                IVs <small>(1 a 32)</small>
              </label>
              <div className="prec-ivs">
                {STATS_SHINY.map((stat) => (
                  <label key={stat} className="prec-iv">
                    <span>{NOME_DO_STAT[stat]}</span>
                    <input
                      data-iv={stat}
                      aria-label={`IV de ${NOME_DO_STAT[stat]}`}
                      type="number"
                      min="1"
                      max="32"
                      inputMode="numeric"
                      value={form.ivs[stat]}
                      onChange={(event) => mudarIv(stat, event.target.value)}
                    />
                  </label>
                ))}
              </div>
            </div>
            {!form.shiny && (
              <div className="prec-campo">
                <label htmlFor="prec-nota">
                  Nota do Pokémon <small>(opcional: deixe vazio para o app calcular)</small>
                </label>
                <input id="prec-nota" aria-label="Nota do Pokémon" inputMode="decimal" placeholder="ex.: 5,432" value={form.nota} onChange={(event) => mudar("nota", event.target.value)} />
              </div>
            )}
            {form.shiny && (
              <>
                <div className="prec-campo">
                  <label htmlFor="prec-nef">
                    Nota na evolução final <small>(opcional: deixe vazio para o app calcular)</small>
                  </label>
                  <input id="prec-nef" aria-label="Nota na evolução final" inputMode="decimal" placeholder="ex.: 7,5 ou 7500" value={form.nef} onChange={(event) => mudar("nef", event.target.value)} />
                </div>
                <label className="prec-check">
                  <input type="checkbox" checked={form.meta} onChange={(event) => mudar("meta", event.target.checked)} />
                  Pokémon meta <small>(+5k)</small>
                </label>
                <label className="prec-check">
                  <input type="checkbox" checked={form.raro} onChange={(event) => mudar("raro", event.target.checked)} />
                  Raro ou top 5 do servidor
                </label>
                {form.raro && (
                  <div className="prec-campo">
                    <label htmlFor="prec-bonus">
                      Bônus de raro ou top 5 <small>(em mil gemas; a tabela não fixa o valor)</small>
                    </label>
                    <input id="prec-bonus" aria-label="Bônus de raro ou top 5" inputMode="decimal" placeholder="ex.: 5" value={form.bonusRaro} onChange={(event) => mudar("bonusRaro", event.target.value)} />
                  </div>
                )}
              </>
            )}
          </section>
          <section className="prec-saida" aria-label="Preço sugerido">
            {conteudoSaida(form, especie, tentar)}
          </section>
        </div>
      </div>
    </main>
  )
}
