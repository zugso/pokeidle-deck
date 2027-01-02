import type { MercadoResposta, MercadoVendas } from "../shared/types"
import { ARQUIVOS, arquivoDaEspecie, vendaDaLinha, type LinhaVenda } from "../shared/precificar/mercado"

/** O arquivo do índice do Mercado: o que existe e até quando vão as vendas. */
type Indice = { ate: number; dias: number; limite: number; especies: Record<string, string> }

const PRAZO_MS = 8000
/** O site confere o índice e as vendas a cada 6 horas: eles mudam uma vez por dia. */
const VALIDADE_MS = 6 * 3600_000
const QUEBRADO = "O arquivo de vendas do Mercado veio quebrado."
const SEM_RESPOSTA = "As vendas do Mercado não carregaram."

/** As mesmas mensagens que o site mostra, para a tela explicar o que houve. */
function mensagemDoErro(e: unknown, status: number): string {
  const error = e as { name?: string; message?: string } | null
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "As vendas do Mercado demoraram a carregar."
  if (e instanceof TypeError || error?.name === "TypeError") return "Sem conexão para baixar as vendas do Mercado."
  if (e instanceof SyntaxError || error?.name === "SyntaxError") return QUEBRADO
  if (status === 404) return "As vendas do Mercado não estão neste endereço."
  return error?.message || SEM_RESPOSTA
}

type Opcoes = {
  /** O endereço do site do PokeIdle Guide. Nos testes, um servidor no próprio computador. */
  base: string
  fetch?: (url: string, init?: RequestInit) => Promise<Response>
  now?: () => number
  prazo?: number
  validade?: number
}

/** Baixa o índice e as vendas do Mercado pelo processo principal: a interface não tem conexão externa. */
export class Mercado {
  #indice: { promessa: Promise<Indice>; em: number } | null = null
  #vendas = new Map<string, { dados: MercadoVendas; em: number }>()
  #baixando = new Map<string, Promise<MercadoVendas>>()
  #fetch: (url: string, init?: RequestInit) => Promise<Response>
  #now: () => number

  constructor(private readonly on: Opcoes) {
    this.#fetch = on.fetch ?? ((url, init) => fetch(url, init))
    this.#now = on.now ?? Date.now
  }

  /** As vendas de uma espécie, como o site entrega: `{ dias, limite, ate, vendas }`. */
  async vendas(nome: string): Promise<MercadoResposta> {
    const guardado = this.#vendas.get(nome)
    if (guardado && this.#now() - guardado.em <= (this.on.validade ?? VALIDADE_MS)) return { ok: true, dados: guardado.dados }
    if (guardado) this.#vendas.delete(nome)
    try {
      let pedido = this.#baixando.get(nome)
      if (!pedido) {
        pedido = this.#baixarVendas(nome)
        this.#baixando.set(nome, pedido)
        pedido.then(
          (dados) => {
            if (this.#baixando.get(nome) === pedido) {
              this.#baixando.delete(nome)
              this.#vendas.set(nome, { dados, em: this.#now() })
            }
          },
          () => {
            if (this.#baixando.get(nome) === pedido) this.#baixando.delete(nome)
          },
        )
      }
      return { ok: true, dados: await pedido }
    } catch (error) {
      return { ok: false, erro: (error as Error).message || SEM_RESPOSTA }
    }
  }

  async #json(url: string, init: RequestInit = {}): Promise<unknown> {
    let status = 0
    try {
      const r = await this.#fetch(url, { signal: AbortSignal.timeout(this.on.prazo ?? PRAZO_MS), ...init })
      status = r.status
      // Arquivo que não existe pode voltar como a página do site, em HTML: só JSON conta como resposta.
      const type = r.headers.get("content-type") ?? ""
      const j = type.includes("json") ? await r.json() : null
      if (!r.ok || !j) throw new Error(`As vendas do Mercado não carregaram (${r.status}).`)
      return j
    } catch (error) {
      throw new Error(mensagemDoErro(error, status))
    }
  }

  #indiceDoMercado(): Promise<Indice> {
    const validade = this.on.validade ?? VALIDADE_MS
    if (this.#indice && this.#now() - this.#indice.em <= validade) return this.#indice.promessa
    const promessa = this.#json(`${this.on.base}${ARQUIVOS.pasta}/indice.json`, { headers: { "cache-control": "no-cache" } }).then((j) => {
      if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error(QUEBRADO)
      const ind = j as Partial<Indice>
      if (typeof ind.ate !== "number" || !ind.especies || typeof ind.especies !== "object") throw new Error(QUEBRADO)
      return {
        ate: ind.ate,
        dias: typeof ind.dias === "number" ? ind.dias : ARQUIVOS.dias,
        limite: typeof ind.limite === "number" ? ind.limite : ARQUIVOS.limite,
        especies: ind.especies as Record<string, string>,
      }
    })
    this.#indice = { promessa, em: this.#now() }
    promessa.catch(() => {
      if (this.#indice?.promessa === promessa) this.#indice = null
    })
    return promessa
  }

  async #baixarVendas(nome: string): Promise<MercadoVendas> {
    const ind = await this.#indiceDoMercado()
    const base = { dias: ind.dias, limite: ind.limite, ate: ind.ate }
    const arquivo = arquivoDaEspecie(nome)
    if (!ind.especies[arquivo]) return { ...base, vendas: [] }
    // O `v` é a última venda do índice: a cada atualização, um endereço novo, e o cache não serve o arquivo velho.
    const j = (await this.#json(`${this.on.base}${ARQUIVOS.pasta}/${arquivo}.json?v=${ind.ate}`)) as { vendas?: unknown }
    if (!Array.isArray(j.vendas) || j.vendas.some((v) => !Array.isArray(v))) throw new Error(QUEBRADO)
    return { ...base, vendas: (j.vendas as LinhaVenda[]).map(vendaDaLinha) }
  }
}
