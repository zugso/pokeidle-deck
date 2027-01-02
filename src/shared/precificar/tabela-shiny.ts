// A tabela de preço dos Shiny, em gemas (o "k" é mil gemas). Todo número da tabela fica em TABELA_SHINY; precoShiny só aplica.
export const TABELA_SHINY = {
  base: 2000,
  // A primeira faixa cujo teto (exclusivo) passa da NEF.
  nef: [
    { ate: 5500, gemas: 3000 },
    { ate: 6000, gemas: 4000 },
    { ate: 6500, gemas: 8000 },
    { ate: 7200, gemas: 13000 },
  ],
  nefTopo: { desde: 7200, gemas: 20000, aCada: 100, mais: 2000 },
  ivs: [
    { stats: ["atk", "spAtk"] as const, acimaDe: 28, gemas: 5000 },
    { stats: ["hp", "def", "spDef"] as const, acimaDe: 28, gemas: 3000 },
    { stats: ["speed"] as const, acimaDe: 30, gemas: 2000 },
  ],
  ivPerfeito: { iv: 32, gemas: 3000 },
  meta: 5000,
  nivel: { acimaDe: 1000, gemasPorNivel: 3 },
  mega: 4000,
  estagioAbaixoDoFinal: -1000,
  flutuacao: { nef: 5000, ivs: 3000, mega: 1000 },
}

export const NOME_DO_STAT = { hp: "HP", atk: "Atk", def: "Def", spAtk: "Sp.Atk", spDef: "Sp.Def", speed: "Speed" } as const
export type NomeStat = keyof typeof NOME_DO_STAT
export const STATS_SHINY: NomeStat[] = ["hp", "atk", "def", "spAtk", "spDef", "speed"]

/** A soma da NEF pela tabela. `nef` é a nota × 1000 (7.500 para a nota 7,5). */
export function gemasDaNef(nef: number, t = TABELA_SHINY): number {
  if (nef >= t.nefTopo.desde) return t.nefTopo.gemas + Math.floor((nef - t.nefTopo.desde) / t.nefTopo.aCada) * t.nefTopo.mais
  return t.nef.find((f) => nef < f.ate)?.gemas ?? t.nefTopo.gemas
}

export type LinhaShiny = { rotulo: string; detalhe: string; gemas: number }
export type PrecoShiny = { linhas: LinhaShiny[]; total: number; flutuacao: number; faixa: { min: number; max: number } }

export type EntradaShiny = {
  nef?: number | null
  ivs?: Partial<Record<NomeStat, number | null>> | null
  nivel?: number
  mega?: boolean
  estagiosAbaixo?: number
  meta?: boolean
  raro?: number
}

/** O preço sugerido de um Shiny, linha por linha, como o site mostra. */
export function precoShiny(input: EntradaShiny, t = TABELA_SHINY): PrecoShiny {
  const { nef = null, ivs = null, nivel = 0, mega = false, estagiosAbaixo = 0, meta = false, raro = 0 } = input
  const linhas: LinhaShiny[] = [{ rotulo: "Shiny", detalhe: "preço base", gemas: t.base }]
  const flutuacoes: number[] = []
  if (nef != null && Number.isFinite(nef)) {
    linhas.push({ rotulo: "Nota na evolução final", detalhe: `NEF ${Math.round(nef)}`, gemas: gemasDaNef(nef, t) })
    flutuacoes.push(t.flutuacao.nef)
  }
  if (ivs) {
    let algumIv = false
    for (const regra of t.ivs) {
      for (const s of regra.stats) {
        const valor = Number(ivs[s])
        if (valor > regra.acimaDe) {
          linhas.push({ rotulo: `IV de ${NOME_DO_STAT[s]}`, detalhe: `${ivs[s]} (acima de ${regra.acimaDe})`, gemas: regra.gemas })
          algumIv = true
        }
      }
    }
    const perfeitos = STATS_SHINY.filter((s) => Number(ivs[s]) >= t.ivPerfeito.iv)
    if (perfeitos.length) {
      linhas.push({
        rotulo: `IV perfeito (${t.ivPerfeito.iv})`,
        detalhe: perfeitos.map((s) => NOME_DO_STAT[s]).join(", "),
        gemas: perfeitos.length * t.ivPerfeito.gemas,
      })
    }
    if (algumIv) flutuacoes.push(t.flutuacao.ivs)
  }
  if (meta) linhas.push({ rotulo: "Pokémon meta", detalhe: "marcado por quem calcula", gemas: t.meta })
  if (nivel > t.nivel.acimaDe) {
    linhas.push({
      rotulo: "Nível",
      detalhe: `${nivel - t.nivel.acimaDe} níveis acima de ${t.nivel.acimaDe}`,
      gemas: (nivel - t.nivel.acimaDe) * t.nivel.gemasPorNivel,
    })
  }
  if (mega) {
    linhas.push({ rotulo: "Mega", detalhe: "já é a mega", gemas: t.mega })
    flutuacoes.push(t.flutuacao.mega)
  }
  if (estagiosAbaixo > 0) {
    linhas.push({
      rotulo: "Ainda evolui",
      detalhe: `${estagiosAbaixo} estágio${estagiosAbaixo === 1 ? "" : "s"} abaixo do final`,
      gemas: estagiosAbaixo * t.estagioAbaixoDoFinal,
    })
  }
  if (raro > 0) linhas.push({ rotulo: "Raro ou top 5 do servidor", detalhe: "bônus digitado", gemas: Math.round(raro) })
  const total = linhas.reduce((s, l) => s + l.gemas, 0)
  const flutuacao = flutuacoes.length ? Math.max(...flutuacoes) : 0
  return { linhas, total, flutuacao, faixa: { min: Math.max(0, total - flutuacao), max: total + flutuacao } }
}
