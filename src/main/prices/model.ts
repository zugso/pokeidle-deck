import type { Answer, Asked, Sale } from "../../shared/types"

type Leaf = { v: number }
type Fork = { f: number; c: number; l: Tree; r: Tree }
type Tree = Leaf | Fork
type Forest = { base: number; trees: Tree[] }
/** O que um treino aprendeu. `guess`: o que ele diria de cada venda sem ter visto aquela venda. */
export type Model = { sales: Sale[]; first: Forest; second: Forest[]; species: Record<string, [shift: number, count: number]>; guess: number[]; /** Da chance que a conta dá para a que foi medida. */ trust: [number, number][]; /** Quantas das vendas mais novas ele acertou. */ hit: number }

/** Um acerto: o preço sugerido ficou a até 25% do que foi pago. */
export const NEAR = 0.25
/** O menor preço em gemas que o mercado aceita. */
const FLOOR = 2
/** Abaixo disso, a conta não aprende nada que valha. */
export const ENOUGH = 500

const FORMS = /^(Mega|Brave|Brute|Furious|Heavy|Charged|Dark|Ancient|Elder|Enraged|War|Hungry|Master|Tribal|Undefeated|Enigmatic|Wardog|Freezing|Lava|Dragon|Ice|Moon|Trickmaster|Psy|Evil|Magnet|Octopus|Metal|Roll|Boxer|Taijutsu|Capoeira|Shiny)\b/
const features = (one: Asked) => [Math.log(one.level), one.nota, one.iv, one.quality, one.power, one.shiny ? 1 : 0, /^Mega /.test(one.name) ? 1 : 0, FORMS.test(one.name) ? 1 : 0]
const kindOf = (one: Asked) => `${one.shiny ? "s" : "n"}|${one.name}`

function median(values: ArrayLike<number>): number {
  const sorted = Float64Array.from(values).sort()
  const half = sorted.length >> 1
  return !sorted.length ? 0 : sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

const walk = (tree: Tree, row: number[]) => {
  while (!("v" in tree)) tree = row[tree.f] <= tree.c ? tree.l : tree.r
  return tree.v
}
const sum = (forest: Forest, row: number[]) => forest.trees.reduce((total, tree) => total + walk(tree, row), forest.base)

/** Árvores que corrigem, uma a uma, o que as anteriores erraram. Um erro muito grande puxa só até certo ponto: uma venda absurda não estraga o resto. */
function grow(rows: number[][], goal: number[], { trees, leaf, depth, seed }: { trees: number; leaf: number; depth: number; seed: number }): Forest {
  const rate = 0.05
  const pull = 0.35
  const count = rows.length
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const cuts = rows[0].map((_, f) => {
    const values = [...new Set(rows.map((row) => row[f]))].sort((a, b) => a - b)
    return values.length <= 64 ? values.slice(0, -1).map((value, i) => (value + values[i + 1]) / 2) : Array.from({ length: 63 }, (_, i) => values[Math.floor(((i + 1) * values.length) / 64)])
  })
  const bins = cuts.map((edges, f) => Uint8Array.from(rows, (row) => { let i = 0; while (i < edges.length && row[f] > edges[i]) i++; return i }))
  const base = median(goal)
  const now = new Float64Array(count).fill(base)
  const error = new Float64Array(count)
  const total = new Float64Array(66)
  const many = new Int32Array(66)
  const split = (picked: Int32Array, level: number): Tree => {
    const size = picked.length
    let all = 0
    for (let i = 0; i < size; i++) all += error[picked[i]]
    let best: { gain: number; f: number; k: number } | undefined
    if (level < depth && size >= 2 * leaf) {
      for (let f = 0; f < cuts.length; f++) {
        if (random() > 0.8) continue
        const column = bins[f]
        total.fill(0)
        many.fill(0)
        for (let i = 0; i < size; i++) {
          const row = picked[i]
          total[column[row]] += error[row]
          many[column[row]]++
        }
        let left = 0
        let on = 0
        for (let k = 0; k < cuts[f].length; k++) {
          left += total[k]
          on += many[k]
          if (on < leaf || size - on < leaf) continue
          const gain = (left * left) / on + (all - left) ** 2 / (size - on) - (all * all) / size
          if (!best || gain > best.gain) best = { gain, f, k }
        }
      }
    }
    if (!best || best.gain < 1e-4) return { v: rate * median(Float64Array.from(picked, (row) => goal[row] - now[row])) }
    const { f, k } = best
    return { f, c: cuts[f][k], l: split(picked.filter((row) => bins[f][row] <= k), level + 1), r: split(picked.filter((row) => bins[f][row] > k), level + 1) }
  }
  const made: Tree[] = []
  for (let t = 0; t < trees; t++) {
    for (let i = 0; i < count; i++) error[i] = Math.max(-pull, Math.min(pull, goal[i] - now[i]))
    const picked: number[] = []
    for (let i = 0; i < count; i++) if (random() < 0.7) picked.push(i)
    const tree = split(Int32Array.from(picked), 0)
    made.push(tree)
    for (let i = 0; i < count; i++) now[i] += walk(tree, rows[i])
  }
  return { base, trees: made }
}

/** As colunas das vendas em listas de números: comparar todas com todas fica rápido. */
type Table = { size: number; names: Int32Array; shiny: Uint8Array; level: Float64Array; nota: Float64Array; quality: Float64Array; power: Float64Array; iv: Float64Array; goal: Float64Array; ids: Map<string, number> }
const tables = new WeakMap<Sale[], Table>()
function table(sales: Sale[]): Table {
  const known = tables.get(sales)
  if (known) return known
  const ids = new Map<string, number>()
  const column = (pick: (one: Sale) => number) => Float64Array.from(sales, pick)
  const made: Table = {
    size: sales.length,
    names: Int32Array.from(sales, (one) => ids.get(one.name) ?? (ids.set(one.name, ids.size), ids.size - 1)),
    shiny: Uint8Array.from(sales, (one) => Number(one.shiny)),
    level: column((one) => Math.log(one.level)),
    nota: column((one) => one.nota),
    quality: column((one) => one.quality),
    power: column((one) => one.power),
    iv: column((one) => one.iv),
    goal: column((one) => Math.log(one.price)),
    ids,
  }
  tables.set(sales, made)
  return made
}

const NEIGHBOURS = 12
/** As vendas mais parecidas, da mais próxima para a mais distante. `own`: a própria venda não conta. */
function closest(at: Table, one: Asked, own: number, many: number): { row: number; far: number }[] {
  const level = Math.log(one.level)
  const name = at.ids.get(one.name) ?? -1
  const shiny = Number(one.shiny)
  const found: { row: number; far: number }[] = []
  let worst = Infinity
  for (let i = 0; i < at.size; i++) {
    if (at.shiny[i] !== shiny || i === own) continue
    const far = ((at.nota[i] - one.nota) / 0.15) ** 2 + ((at.level[i] - level) / 0.7) ** 2 + ((at.quality[i] - one.quality) / 0.15) ** 2 + ((at.power[i] - one.power) / 0.7) ** 2 + ((at.iv[i] - one.iv) / 15) ** 2 + (at.names[i] === name ? 0 : 3)
    if (far >= worst) continue
    let to = found.length
    while (to > 0 && found[to - 1].far > far) to--
    found.splice(to, 0, { row: i, far })
    if (found.length > many) found.pop()
    if (found.length === many) worst = found[many - 1].far
  }
  return found
}

/** O valor abaixo do qual fica a parte pedida do peso. */
function share(pairs: [value: number, weight: number][], part: number): number {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0])
  const all = sorted.reduce((total, one) => total + one[1], 0)
  let sofar = 0
  for (const [value, weight] of sorted) if ((sofar += weight) >= part * all) return value
  return sorted.at(-1)?.[0] ?? 0
}

function around(at: Table, one: Asked, own = -1): number[] {
  const pairs = closest(at, one, own, NEIGHBOURS).map(({ row, far }): [number, number] => [at.goal[row], Math.exp(-far / 4) + 1e-6])
  return [share(pairs, 0.5), share(pairs, 0.25), share(pairs, 0.75)]
}

/** Quanto cada espécie foge do que as contas dela diriam. Com poucas vendas, a diferença pesa menos. */
function shifts(sales: Sale[], rest: number[], skip: (i: number) => boolean) {
  const groups = new Map<string, number[]>()
  sales.forEach((one, i) => {
    if (skip(i)) return
    const key = kindOf(one)
    const group = groups.get(key)
    if (group) group.push(rest[i])
    else groups.set(key, [rest[i]])
  })
  return new Map([...groups].map(([key, values]) => [key, [(median(values) * values.length) / (values.length + 3), Math.log1p(values.length)] as [number, number]]))
}

type Core = Pick<Model, "sales" | "first" | "second" | "species">
function learn(sales: Sale[]): Core {
  const goal = sales.map((one) => Math.log(one.price))
  const plain = sales.map(features)
  const first = grow(plain, goal, { trees: 150, leaf: 15, depth: 5, seed: 1 })
  const start = plain.map((row) => sum(first, row))
  const rest = goal.map((value, i) => value - start[i])
  // Cada venda só recebe o que as outras ensinam, senão ela veria o próprio preço.
  const folds = [0, 1, 2, 3, 4].map((fold) => shifts(sales, rest, (i) => i % 5 === fold))
  const at = table(sales)
  const rows = sales.map((one, i) => [...plain[i], ...(folds[i % 5].get(kindOf(one)) ?? [0, 0]), ...around(at, one, i), start[i]])
  const second = [77, 154, 231].map((seed) => grow(rows, goal, { trees: 220, leaf: 10, depth: 6, seed }))
  return { sales, first, second, species: Object.fromEntries(shifts(sales, rest, () => false)) }
}

/** O logaritmo do preço provável. */
function guess(core: Core, one: Asked): number {
  const plain = features(one)
  const row = [...plain, ...(core.species[kindOf(one)] ?? [0, 0]), ...around(table(core.sales), one), sum(core.first, plain)]
  return core.second.reduce((total, forest) => total + sum(forest, row), 0) / core.second.length
}

/** O que o modelo diria de cada venda se nunca a tivesse visto. */
function blind(sales: Sale[]): number[] {
  const out = new Array<number>(sales.length)
  for (let fold = 0; fold < 4; fold++) {
    const core = learn(sales.filter((_, i) => i % 4 !== fold))
    sales.forEach((one, i) => i % 4 === fold && (out[i] = guess(core, one)))
  }
  return out
}

/** Escolhe o preço com mais vendas parecidas por perto, e diz quantas ficam. */
function choose(core: Core, guesses: number[], one: Asked): Answer {
  const at = table(core.sales)
  const middle = guess(core, one)
  const level = Math.log(one.level)
  const name = at.ids.get(one.name) ?? -1
  const found: { row: number; far: number }[] = []
  for (let i = 0; i < at.size; i++) {
    if (at.shiny[i] !== Number(one.shiny)) continue
    found.push({ row: i, far: ((guesses[i] - middle) / 0.25) ** 2 + ((at.nota[i] - one.nota) / 0.25) ** 2 + (at.level[i] - level) ** 2 + (at.names[i] === name ? 0 : 1) })
  }
  found.sort((a, b) => a.far - b.far)
  // Nos preços baixos só existem números inteiros: vale o que foi pago. Nos altos, vale o quanto cada venda fugiu do previsto.
  const pairs = found.slice(0, 60).map(({ row, far }): [number, number] => [Math.exp(middle) < 12 ? core.sales[row].price : Math.exp(at.goal[row] - guesses[row] + middle), Math.exp(-far / 3)])
  const round = (value: number) => Math.max(FLOOR, Math.round(value))
  if (!pairs.length) return { price: round(Math.exp(middle)), low: round(Math.exp(middle) / 2), high: round(Math.exp(middle) * 2), chance: 0 }
  const all = pairs.reduce((total, [, weight]) => total + weight, 0) || 1
  let best = -1
  let price = round(Math.exp(middle))
  let chance = 0
  for (let k = -40; k <= 40; k++) {
    const tried = round(Math.exp(middle + k * 0.02))
    const good = pairs.reduce((total, [value, weight]) => total + (Math.abs(tried / value - 1) <= NEAR ? weight : 0), 0) / all - Math.abs(k) * 0.0008
    if (good > best) (best = good), (price = tried), (chance = good)
  }
  return { price, low: Math.min(price, round(share(pairs, 0.15))), high: Math.max(price, round(share(pairs, 0.85))), chance: Math.max(0, chance) }
}

/** Da chance calculada para a medida, em grupos que nunca descem. */
function measure(tried: { chance: number; good: boolean }[]): [number, number][] {
  const sorted = [...tried].sort((a, b) => a.chance - b.chance)
  const size = Math.max(40, Math.ceil(sorted.length / 8))
  const groups: { chance: number; good: number; count: number }[] = []
  for (let i = 0; i < sorted.length; i += size) {
    const part = sorted.slice(i, i + size)
    groups.push({ chance: part.reduce((total, one) => total + one.chance, 0), good: part.filter((one) => one.good).length, count: part.length })
    while (groups.length > 1 && groups.at(-1)!.good / groups.at(-1)!.count < groups.at(-2)!.good / groups.at(-2)!.count) {
      const last = groups.pop()!
      const into = groups.at(-1)!
      into.chance += last.chance
      into.good += last.good
      into.count += last.count
    }
  }
  return groups.map((one) => [one.chance / one.count, one.good / one.count])
}

export function trusted(trust: [number, number][], chance: number): number {
  if (!trust.length) return chance
  const next = trust.findIndex(([value]) => value >= chance)
  if (next === -1) return trust.at(-1)![1]
  if (next === 0) return trust[0][1]
  const [[a, from], [b, to]] = [trust[next - 1], trust[next]]
  return b === a ? to : from + ((chance - a) / (b - a)) * (to - from)
}

export const good = (said: number, paid: number) => Math.abs(said / paid - 1) <= NEAR

/** Aprende com as vendas, da mais velha para a mais nova. Antes, mede: treina com o começo e tenta adivinhar o quinto mais novo. */
export function train(sales: Sale[]): Model {
  const old = sales.slice(0, Math.floor(sales.length * 0.8))
  const core = learn(old)
  const guesses = blind(old)
  const tried = sales.slice(old.length).map((one) => {
    const { price, chance } = choose(core, guesses, one)
    return { chance, good: good(price, one.price) }
  })
  return { ...learn(sales), guess: blind(sales), trust: measure(tried), hit: tried.filter((one) => one.good).length / Math.max(1, tried.length) }
}

export function answer(model: Model, one: Asked): Answer {
  const raw = choose(model, model.guess, one)
  return { ...raw, chance: trusted(model.trust, raw.chance) }
}

/** As vendas mais parecidas, para a pessoa conferir. */
export const similar = (model: Model, one: Asked, many: number): Sale[] => closest(table(model.sales), one, -1, many).map(({ row }) => model.sales[row])
