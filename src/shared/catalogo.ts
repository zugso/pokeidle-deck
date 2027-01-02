// O catálogo compacto de espécies vira o que o precificador precisa: bases, evoluções e megas.
import { ESPECIES } from "./especies"

export type Destino = { pokeId: number; temArte: boolean }

export type Especie = {
  pokeId: number
  nome: string
  tipos: string[]
  baseHp: number
  baseAtk: number
  baseDef: number
  baseSpAtk: number
  baseSpDef: number
  baseSpeed: number
  /** Id da espécie base, quando é uma mega. */
  megaDeDex: number | null
  /** As evoluções que saem desta espécie, com a marca de ter arte no jogo. */
  destinos: Destino[]
}

export type EspecieFicha = { pokeId: number; nome: string; tipos: string[] }

export const CATALOGO: Especie[] = ESPECIES.map((e) => ({
  pokeId: e.i,
  nome: e.n,
  tipos: e.t,
  baseHp: e.b[0],
  baseAtk: e.b[1],
  baseDef: e.b[2],
  baseSpAtk: e.b[3],
  baseSpDef: e.b[4],
  baseSpeed: e.b[5],
  megaDeDex: e.m ?? null,
  destinos: e.d.map(([pokeId, temArte]) => ({ pokeId, temArte: temArte === 1 })),
}))

export const POR_ID: Map<number, Especie> = new Map(CATALOGO.map((e) => [e.pokeId, e]))

/** As megas ganham da ficha antiga de mesmo nome, como no site. */
export const POR_NOME: Map<string, Especie> = (() => {
  const mapa = new Map<string, Especie>()
  const ordenadas = [...CATALOGO].sort((a, b) => Number(b.megaDeDex != null) - Number(a.megaDeDex != null))
  for (const e of ordenadas) if (!mapa.has(e.nome.toLowerCase())) mapa.set(e.nome.toLowerCase(), e)
  return mapa
})()

export const LISTA_FICHA: EspecieFicha[] = [...POR_NOME.values()].map((e) => ({ pokeId: e.pokeId, nome: e.nome, tipos: e.tipos }))
export const NOMES_ESPECIES: string[] = [...POR_NOME.values()].map((e) => e.nome).sort((a, b) => a.localeCompare(b, "pt-BR"))

export const especiePorNome = (nome: string): Especie | undefined => POR_NOME.get(nome.trim().toLowerCase())
