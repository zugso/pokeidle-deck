// A nota de um Pokémon pela conta do próprio jogo: a força de nascimento vira uma nota de 0 a 10.
// Porte fiel de `nota-pokemon.mjs` do PokeIdle, só com o que o precificador usa.

export type StatKey = "hp" | "atk" | "def" | "spAtk" | "spDef" | "speed"
export type StatMap = Record<StatKey, number>
export type BasesObj = Partial<StatMap> & { baseHp?: number; baseAtk?: number; baseDef?: number; baseSpAtk?: number; baseSpDef?: number; baseSpeed?: number }
export type Bases = BasesObj | null | undefined

export const STAT_KEYS: StatKey[] = ["hp", "atk", "def", "spAtk", "spDef", "speed"]
export const IV_POR_STAT = { min: 1, max: 32 }
export const IV_STATS = 6
export const IV_MIN = IV_STATS * IV_POR_STAT.min
export const IV_MAX = IV_STATS * IV_POR_STAT.max

export const QUALIDADE_MIN = 0.8
export const QUALIDADE_MAX = 1.8
export const EXPO_QUALIDADE: StatMap = { hp: 0.95, atk: 0.8, def: 0.8, spAtk: 0.8, spDef: 0.8, speed: 0.95 }

export const POTENCIA_MIN = 1
export const POTENCIA_MAX = 5
export const BONUS_POTENCIA = [0, 0.05, 0.1, 0.25, 1]
export const multPotencia = (n: number) => 1 + (BONUS_POTENCIA[(Math.round(n) || 1) - 1] ?? 0)
export const MULT_SHINY_STATS = 3
export const MULT_LENDARIO_STATS = 4
export const multDeNascenca = (potencia: number, shiny: boolean, lendario = false) =>
  multPotencia(potencia) * (shiny ? MULT_SHINY_STATS : 1) * (lendario ? MULT_LENDARIO_STATS : 1)
export const REF_BASE: StatMap = { hp: 80, atk: 80, def: 80, spAtk: 80, spDef: 80, speed: 80 }
export const GANHO_MIN_EVOLUCAO = 0.1

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export function ivsDeSoma(soma: number): StatMap {
  const s = limitar(Math.round(Number(soma) || IV_MIN), IV_MIN, IV_MAX)
  const med = Math.floor(s / IV_STATS)
  const rest = s - med * IV_STATS
  const ivs = Object.fromEntries(STAT_KEYS.map((k) => [k, med])) as StatMap
  for (let i = 0; i < rest; i++) ivs[STAT_KEYS[i % IV_STATS]]++
  return ivs
}

function basesDe(bases: Bases): StatMap {
  const b: BasesObj = bases ?? REF_BASE
  return {
    hp: b.hp ?? b.baseHp ?? REF_BASE.hp,
    atk: b.atk ?? b.baseAtk ?? REF_BASE.atk,
    def: b.def ?? b.baseDef ?? REF_BASE.def,
    spAtk: b.spAtk ?? b.baseSpAtk ?? REF_BASE.spAtk,
    spDef: b.spDef ?? b.baseSpDef ?? REF_BASE.spDef,
    speed: b.speed ?? b.baseSpeed ?? REF_BASE.speed,
  }
}

export type Nascimento = {
  iv?: number | null
  ivs?: Partial<StatMap> | null
  qualidade?: number | null
  qualidadeExtra?: number | null
  quality?: number | null
  potencia?: number | null
  shiny?: boolean
  lendario?: boolean
  bases?: Bases
}

export function somaStatsNascimento({ iv, ivs: ivsRaw, qualidade, qualidadeExtra, quality, potencia, shiny = false, lendario = false, bases }: Nascimento): number {
  const b = basesDe(bases)
  const ivs = ivsRaw ?? ivsDeSoma(iv ?? IV_MIN)
  const q = limitar(Number(qualidade ?? qualidadeExtra ?? quality) || 1, QUALIDADE_MIN, QUALIDADE_MAX)
  const p = limitar(Math.round(Number(potencia) || POTENCIA_MIN), POTENCIA_MIN, POTENCIA_MAX)
  const mult = multDeNascenca(p, shiny, lendario)
  let soma = 0
  for (const k of STAT_KEYS) {
    soma += Math.round((b[k] + 2 * (Number(ivs[k]) || IV_POR_STAT.min)) * q ** EXPO_QUALIDADE[k] * mult)
  }
  return soma
}

function limitesForca({ bases }: { bases?: Bases } = {}) {
  const min = somaStatsNascimento({ iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, shiny: false, bases })
  const max = somaStatsNascimento({ iv: IV_MAX, qualidade: QUALIDADE_MAX, potencia: POTENCIA_MAX, shiny: true, bases })
  return { min: Math.max(1, min), max: Math.max(min + 1, max) }
}

export function notaDeForca(soma: number, limites: { min: number; max: number } | null = null): number {
  const { min, max } = limites ?? limitesForca()
  const s = limitar(Number(soma) || min, min, max)
  if (max <= min) return 0
  const lo = Math.log(min)
  const hi = Math.log(max)
  const bruta = (10 * (Math.log(Math.max(1, s)) - lo)) / (hi - lo)
  return Math.round(limitar(bruta, 0, 10) * 1000) / 1000
}

export function eixosForca(params: Nascimento & { basesLimites?: Bases }) {
  const { basesLimites, ...resto } = params
  const args: Nascimento = { iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, shiny: false, ...resto }
  const limites = limitesForca({ bases: basesLimites ?? args.bases })
  const logAtual = Math.log(somaStatsNascimento(args))
  const ganho = (patch: Nascimento) => {
    const patched = { ...args, ...patch }
    const s = somaStatsNascimento(patched)
    return Math.max(0, logAtual - Math.log(Math.max(1, s)))
  }
  const deltas = {
    iv: ganho({ ivs: ivsDeSoma(IV_MIN) }),
    qualidade: ganho({ qualidade: QUALIDADE_MIN }),
    potencia: ganho({ potencia: POTENCIA_MIN }),
    shiny: ganho({ shiny: false }),
  }
  const total = Object.values(deltas).reduce((a, b) => a + b, 0)
  const div = total > 1e-9 ? total : 1
  return {
    iv: deltas.iv / div,
    qualidade: deltas.qualidade / div,
    potencia: deltas.potencia / div,
    shiny: deltas.shiny / div,
    soma: somaStatsNascimento(args),
    limites,
  }
}

export function scoreForca(params: Nascimento & { basesLimites?: Bases }, { limitesRef = false }: { limitesRef?: boolean } = {}): number {
  const args: Nascimento = { iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, shiny: false, ...params }
  const limites = limitesRef ? limitesForca() : limitesForca(args)
  return limitar(notaDeForca(somaStatsNascimento(args), limites) / 10, 0, 1)
}

export function limitesScoreEspecie(bases: Bases): { min: number; max: number } {
  const b = bases ?? REF_BASE
  const min = scoreForca({ iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, shiny: false, bases: b }, { limitesRef: true })
  const max = scoreForca({ iv: IV_MAX, qualidade: QUALIDADE_MAX, potencia: POTENCIA_MAX, shiny: true, bases: b }, { limitesRef: true })
  return { min, max: Math.max(min, max) }
}

export function notaDeScore(score: number, limites: { min: number; max: number }): number {
  const { min, max } = limites
  const s = limitar(Number(score) || min, min, max)
  if (max <= min) return 0
  return Math.round(((10 * (s - min)) / (max - min)) * 1000) / 1000
}

export type NotaAncestral = { bases: Bases; passos: number }

export type NotaPokemonArgs = Nascimento & {
  basesLimites?: Bases
  basesAncestrais?: NotaAncestral[] | null
}

export function notaPokemon(input: NotaPokemonArgs) {
  const { basesAncestrais, basesLimites, ...resto } = input
  const args = { ...resto, basesLimites: basesLimites ?? input.bases }
  const limitesScore = limitesScoreEspecie(args.basesLimites ?? args.bases)
  const score = scoreForca(
    {
      iv: args.iv,
      ivs: args.ivs,
      qualidade: args.qualidade,
      potencia: args.potencia,
      shiny: args.shiny,
      bases: args.bases,
    },
    { limitesRef: true },
  )
  let nota = notaDeScore(score, limitesScore)
  for (const { bases: b, passos } of basesAncestrais ?? []) {
    const scoreAnc = scoreForca({ iv: args.iv, ivs: args.ivs, qualidade: args.qualidade, potencia: args.potencia, shiny: args.shiny, bases: b }, { limitesRef: true })
    const notaAnc = notaDeScore(scoreAnc, limitesScoreEspecie(b))
    const piso = Math.min(10, notaAnc + (Number(passos) || 1) * GANHO_MIN_EVOLUCAO)
    if (piso > nota) nota = piso
  }
  nota = Math.round(nota * 1000) / 1000
  const { soma, ...eixos } = eixosForca(args)
  return { nota, eixos, soma, score, limites: limitesScore }
}

export function basesDaEspecie(esp: { baseHp: number; baseAtk: number; baseDef: number; baseSpAtk: number; baseSpDef: number; baseSpeed: number } | null | undefined): StatMap | null {
  if (!esp) return null
  return {
    hp: esp.baseHp,
    atk: esp.baseAtk,
    def: esp.baseDef,
    spAtk: esp.baseSpAtk,
    spDef: esp.baseSpDef,
    speed: esp.baseSpeed,
  }
}

const STATS_REFINAVEIS = ["hp", "atk", "def", "spAtk", "spDef"] as const
const REFINO_TETO_TECNICO = 9999
const inteiro = (v: unknown) => {
  const n = Math.floor(Number(v) || 0)
  return n > 0 ? Math.min(REFINO_TETO_TECNICO, n) : 0
}
export function normalizarRefino(bruto: unknown): Record<(typeof STATS_REFINAVEIS)[number], number> {
  let cru = bruto
  if (typeof bruto === "string") {
    try {
      cru = JSON.parse(bruto)
    } catch {
      cru = null
    }
  }
  const out = {} as Record<(typeof STATS_REFINAVEIS)[number], number>
  for (const k of STATS_REFINAVEIS) out[k] = inteiro((cru as Record<string, unknown> | null)?.[k])
  return out
}

export function basesComRefino(especie: { baseHp?: number; baseAtk?: number; baseDef?: number; baseSpAtk?: number; baseSpDef?: number; baseSpeed?: number } | null | undefined, bonus: unknown): StatMap {
  const b = normalizarRefino(bonus)
  return {
    hp: (especie?.baseHp ?? 0) + b.hp,
    atk: (especie?.baseAtk ?? 0) + b.atk,
    def: (especie?.baseDef ?? 0) + b.def,
    spAtk: (especie?.baseSpAtk ?? 0) + b.spAtk,
    spDef: (especie?.baseSpDef ?? 0) + b.spDef,
    speed: especie?.baseSpeed ?? 0,
  }
}

export type PokemonParaNota = {
  iv?: number | null
  ivTotal?: number | null
  ivs?: Partial<StatMap> | null
  quality?: number | null
  qualidade?: number | null
  potencia?: number | null
  shiny?: boolean
  refino?: unknown
}

export type EspecieParaNota = {
  baseHp: number
  baseAtk: number
  baseDef: number
  baseSpAtk: number
  baseSpDef: number
  baseSpeed: number
  notaAncestrais?: NotaAncestral[]
}

export function notaDePokemon(pk: PokemonParaNota, esp: EspecieParaNota | null = null): number | null {
  const iv =
    pk?.iv ??
    pk?.ivTotal ??
    (pk?.ivs ? Object.values(pk.ivs).reduce((s, v) => s + (Number(v) || 0), 0) : null)
  if (iv == null || !Number.isFinite(Number(iv))) return null
  const basesLimites = esp ? basesDaEspecie(esp) : ((pk as { bases?: Bases }).bases ?? null)
  const bases = esp ? basesComRefino(esp, pk?.refino) : basesLimites
  return notaPokemon({
    basesAncestrais: esp?.notaAncestrais ?? null,
    iv: Math.round(Number(iv)),
    ivs: pk?.ivs ?? undefined,
    qualidade: Number(pk?.quality ?? pk?.qualidade) || 1,
    potencia: Math.min(POTENCIA_MAX, Math.max(POTENCIA_MIN, Number(pk?.potencia) || 1)),
    shiny: !!pk?.shiny,
    bases,
    basesLimites,
  }).nota
}
