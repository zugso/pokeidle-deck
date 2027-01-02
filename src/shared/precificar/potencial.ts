// A nota de agora e a nota na evolução final (ou na mega dela): é a NEF da tabela de preço dos Shiny.
// Porte de `potencial.js` do site, usando o catálogo compacto do app.
import { CATALOGO, type Especie, POR_ID } from "../catalogo"
import { basesDaEspecie, notaDePokemon, type NotaAncestral, type PokemonParaNota } from "./nota"

export type EspecieComAncestrais = Especie & { notaAncestrais?: NotaAncestral[] }
export type OpcaoPotencial = { nome: string; passos: number; nota: number | null }
export type Potencial = {
  notaAtual: number | null
  notaFinal: number | null
  nef: number | null
  forma: string | null
  estagiosAbaixo: number
  mega: boolean
  opcoes: OpcaoPotencial[]
}

let megasPorBase: Map<number, Especie[]> | null = null
let paisPorEspecie: Map<number, Set<number>> | null = null

/** As megas de cada espécie base, pelo `megaDeDex` que cada mega aponta. */
function megasDe(): Map<number, Especie[]> {
  if (!megasPorBase) {
    megasPorBase = new Map()
    for (const e of CATALOGO) {
      if (e.megaDeDex == null) continue
      const lista = megasPorBase.get(e.megaDeDex) ?? []
      lista.push(e)
      megasPorBase.set(e.megaDeDex, lista)
    }
  }
  return megasPorBase
}

/** Quem evolui para cada espécie (as megas contam como evolução da base), para achar as formas anteriores. */
function paisDe(): Map<number, Set<number>> {
  if (!paisPorEspecie) {
    paisPorEspecie = new Map()
    const ligar = (filho: number, pai: number) => {
      const set = paisPorEspecie!.get(filho) ?? new Set<number>()
      set.add(pai)
      paisPorEspecie!.set(filho, set)
    }
    for (const e of CATALOGO) {
      for (const d of e.destinos) if (POR_ID.has(d.pokeId)) ligar(d.pokeId, e.pokeId)
      if (e.megaDeDex != null && POR_ID.has(e.megaDeDex)) ligar(e.pokeId, e.megaDeDex)
    }
  }
  return paisPorEspecie
}

/** A espécie com `notaAncestrais` (as bases de cada forma anterior e a distância até ela), como o cliente do jogo monta. */
export function comAncestrais(especie: Especie): EspecieComAncestrais {
  const pais = paisDe()
  const passos = new Map<number, number>()
  let fila = [especie.pokeId]
  for (let n = 1; fila.length; n++) {
    const proxima: number[] = []
    for (const id of fila) {
      for (const pai of pais.get(id) ?? []) {
        if (passos.has(pai) || pai === especie.pokeId) continue
        passos.set(pai, n)
        proxima.push(pai)
      }
    }
    fila = proxima
  }
  if (!passos.size) return especie
  const notaAncestrais = [...passos].map(([id, p]) => ({ bases: basesDaEspecie(POR_ID.get(id)), passos: p }))
  return { ...especie, notaAncestrais }
}

export const ehMega = (especie: { megaDeDex?: number | null; nome?: string } | null | undefined): boolean =>
  especie?.megaDeDex != null || /^Mega /.test(especie?.nome ?? "")

/** Os últimos estágios a partir da espécie, com quantas evoluções faltam até cada um (ramificadas inclusive). */
export function finaisDe(especie: Especie): { especie: Especie; passos: number }[] {
  const finais: { especie: Especie; passos: number }[] = []
  const visitar = (esp: Especie, passos: number, vistos: Set<number>) => {
    const proximos = esp.destinos
      .filter((d) => d.temArte && !vistos.has(d.pokeId))
      .map((d) => POR_ID.get(d.pokeId))
      .filter((e): e is Especie => !!e)
    if (!proximos.length) {
      finais.push({ especie: esp, passos })
      return
    }
    for (const proximo of proximos) visitar(proximo, passos + 1, new Set([...vistos, proximo.pokeId]))
  }
  visitar(especie, 0, new Set([especie.pokeId]))
  return finais
}

/**
 * `pk`: { ivs, qualidade, potencia, shiny }. Devolve a nota atual e a maior nota entre os últimos estágios e as megas
 * deles (no empate, a que está mais perto), × 1000 na NEF; `opcoes` traz todas, para a tela mostrar de onde veio.
 */
export function potencialDoPokemon(especie: Especie, pk: PokemonParaNota): Potencial {
  const nota = (esp: Especie) => notaDePokemon(pk, comAncestrais(esp))
  const mega = ehMega(especie)
  const megas = megasDe()
  const finais = mega ? [{ especie, passos: 0 }] : finaisDe(especie)
  const opcoes = finais.flatMap(({ especie: f, passos }) =>
    [f, ...(megas.get(f.pokeId) ?? [])].map((e) => ({ nome: e.nome, passos, nota: nota(e) })),
  )
  const melhor = opcoes.filter((o): o is OpcaoPotencial & { nota: number } => o.nota != null).sort((a, b) => b.nota - a.nota || a.passos - b.passos)[0] ?? null
  return {
    notaAtual: nota(especie),
    notaFinal: melhor?.nota ?? null,
    nef: melhor ? Math.round(melhor.nota * 1000) : null,
    forma: melhor?.nome ?? null,
    estagiosAbaixo: melhor?.passos ?? finais[0]?.passos ?? 0,
    mega,
    opcoes,
  }
}
