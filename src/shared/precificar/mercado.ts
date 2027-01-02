// O Precificar dos não Shiny: a faixa de preço pelas vendas parecidas do Mercado.
// Porte fiel de `mercado.js` do site, sem DOM e sem rede: recebe as vendas já baixadas.
export const ARQUIVOS = { pasta: "/data/mercado-precos", dias: 30, limite: 3000 }
export const CAMPOS_DA_VENDA = ["nivel", "nota", "potencia", "iv", "qualidade", "unit", "moeda", "em"] as const

export type Moeda = "ouro" | "gema"
export type VendaMercado = {
  nivel: number | null
  nota: number | null
  potencia: number | null
  iv: number | null
  qualidade: number | null
  unit: number
  moeda: Moeda
  em: number
}
/** Uma linha crua do arquivo do Mercado, antes de virar venda. */
export type LinhaVenda = [number | null, number | null, number | null, number | null, number | null, number, "g" | "o", number]

/** O nome do arquivo da espécie: sem acento e em minúsculas, o resto vira hífen ("Mr. Mime" → "mr-mime"). */
export function arquivoDaEspecie(nome: string | null | undefined): string {
  return String(nome ?? "")
    .replace(/^✨\s*/, "")
    .replace(/♀/g, "-f")
    .replace(/♂/g, "-m")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export const linhaDaVenda = (v: Partial<VendaMercado>): LinhaVenda => [
  v.nivel ?? null,
  v.nota ?? null,
  v.potencia ?? null,
  v.iv ?? null,
  v.qualidade ?? null,
  v.unit ?? 0,
  v.moeda === "gema" ? "g" : "o",
  Math.round((v.em ?? 0) / 60_000),
]

export const vendaDaLinha = ([nivel, nota, potencia, iv, qualidade, unit, moeda, minuto]: LinhaVenda): VendaMercado => ({
  nivel,
  nota,
  potencia,
  iv,
  qualidade,
  unit,
  moeda: moeda === "g" ? "gema" : "ouro",
  em: minuto * 60_000,
})

export const COMPARAVEIS = {
  janelasNota: [0.08, 0.12, 0.18, 0.30],
  janelasCarac: [0.08, 0.15, 0.25, 0.4],
  janelasNivel: [1.25, 1.5, 2, 3],
  folgaNivel: 50,
  minAmostra: 6,
  minFaixa: 2,
}
export const MOEDAS: Moeda[] = ["ouro", "gema"]

/** O quantil `q` de uma lista já ordenada, com interpolação linear entre os vizinhos. */
export function quantilArray(ordenados: number[], q: number): number | null {
  const n = ordenados.length
  if (!n) return null
  if (n === 1) return ordenados[0]
  const pos = q * (n - 1)
  const base = Math.floor(pos)
  const resto = pos - base
  return base + 1 < n ? ordenados[base] + resto * (ordenados[base + 1] - ordenados[base]) : ordenados[base]
}

const mediaDe = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
const ultima = <T,>(a: T[]): T | undefined => a[a.length - 1]

export type FaixaDePreco = {
  n: number
  nOutliers?: number
  faixa?: [number, number]
  mediana?: number | null
  media?: number | null
  min?: number | null
  max?: number | null
  outliers?: { unit: number; nota: number | null; nivel: number | null; potencia: number | null; em: number | null }[]
}

/** A faixa é do 1º ao 3º quartil (P25–P75); os preços absurdos saem da conta e aparecem à parte. */
export function faixaDePreco(vendas: VendaMercado[]): FaixaDePreco {
  const ord = vendas.filter((v) => Number.isFinite(v.unit) && v.unit > 0).sort((a, b) => a.unit - b.unit)
  const n = ord.length
  if (!n) return { n: 0 }
  const precos = ord.map((v) => v.unit)
  const q1 = quantilArray(precos, 0.25)!
  const q3 = quantilArray(precos, 0.75)!
  const iqr = q3 - q1
  const marcar = n >= 5 && iqr > 0
  const cercaBaixa = marcar ? q1 - 1.5 * iqr : -Infinity
  const cercaAlta = marcar ? q3 + 1.5 * iqr : Infinity
  const limpos = ord.filter((v) => v.unit >= cercaBaixa && v.unit <= cercaAlta)
  const outliers = ord.filter((v) => v.unit < cercaBaixa || v.unit > cercaAlta)
  const precosLimpos = limpos.map((v) => v.unit)
  return {
    n,
    nOutliers: outliers.length,
    faixa: marcar ? [q1, q3] : [precos[0], ultima(precos)!],
    mediana: quantilArray(precosLimpos, 0.5),
    media: mediaDe(precosLimpos),
    min: precosLimpos[0] ?? null,
    max: ultima(precosLimpos) ?? null,
    outliers: outliers.map((v) => ({ unit: v.unit, nota: v.nota ?? null, nivel: v.nivel ?? null, potencia: v.potencia ?? null, em: v.em ?? null })),
  }
}

/** A faixa de nível de um passo: do nível ÷ fator ao nível × fator, com pelo menos ±50. */
export function faixaDeNivel(nivel: number, fator: number): [number, number] {
  return [
    Math.max(1, Math.round(Math.min(nivel / fator, nivel - COMPARAVEIS.folgaNivel))),
    Math.round(Math.max(nivel * fator, nivel + COMPARAVEIS.folgaNivel)),
  ]
}

const noNivel = (v: VendaMercado, faixa: [number, number] | null) => faixa == null || (v.nivel != null && v.nivel >= faixa[0] && v.nivel <= faixa[1])

type Passo = { i: number; faixaNivel: [number, number] | null }
type Cabe = (v: VendaMercado, passo: Passo) => boolean

function abrirAte(vendas: VendaMercado[], passos: Passo[], cabe: Cabe): { sel: VendaMercado[]; passo: Passo } | null {
  let ultimo: { sel: VendaMercado[]; passo: Passo } | null = null
  for (const passo of passos) {
    ultimo = { sel: vendas.filter((v) => cabe(v, passo)), passo }
    if (ultimo.sel.length >= COMPARAVEIS.minAmostra) break
  }
  return ultimo
}

const medianaSimples = (xs: (number | null)[]) => {
  const s = xs.filter((x): x is number => x != null).sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : null
}

export type AlvoMercado = {
  nota?: number | null
  nivel?: number | null
  potencia?: number | null
  qualidade?: number | null
  iv?: number | null
}
export type ModoComparacao = "nota" | "caracteristicas" | "nivel" | "especie"
export type ResultadoMercado = {
  modo: ModoComparacao
  janela: number | null
  faixaNivel: [number, number] | null
  vendasEspecie: number
  comparaveis: VendaMercado[]
  notaMedianaEspecie: number | null
  moeda: Record<Moeda, FaixaDePreco>
}

/** Tenta, nesta ordem, até achar 2 parecidas: nota e nível; sem a nota, potência/qualidade/IV e nível; só o nível; todas. */
export function precoPeloMercado(vendas: VendaMercado[], alvo: AlvoMercado = {}): ResultadoMercado {
  const { nota = null, nivel = null, potencia = null, qualidade = null, iv = null } = alvo
  const temNivel = Number.isFinite(nivel) && (nivel as number) > 0
  const passos: Passo[] = COMPARAVEIS.janelasNivel.map((fator, i) => ({ i, faixaNivel: temNivel ? faixaDeNivel(nivel as number, fator) : null }))
  const tentativas: [ModoComparacao, Cabe][] = []
  if (Number.isFinite(nota) && (nota as number) > 0) {
    const n = nota as number
    tentativas.push([
      "nota",
      (v, p) => v.nota != null && Math.abs(v.nota - n) <= n * COMPARAVEIS.janelasNota[p.i] && noNivel(v, p.faixaNivel),
    ])
  } else if (potencia != null || qualidade != null || iv != null) {
    tentativas.push([
      "caracteristicas",
      (v, p) => {
        const w = COMPARAVEIS.janelasCarac[p.i]
        return (
          (potencia == null || v.potencia === potencia) &&
          (qualidade == null || v.qualidade == null || Math.abs(v.qualidade - qualidade) <= Math.max(0.3, qualidade * w)) &&
          (iv == null || v.iv == null || Math.abs(v.iv - iv) <= Math.max(8, 192 * w)) &&
          noNivel(v, p.faixaNivel)
        )
      },
    ])
  }
  if (temNivel) tentativas.push(["nivel", (v, p) => noNivel(v, p.faixaNivel)])

  let escolha: { modo: ModoComparacao; sel: VendaMercado[]; passo: Passo } | null = null
  for (const [modo, cabe] of tentativas) {
    const r = abrirAte(vendas, passos, cabe)
    if (r && r.sel.length >= COMPARAVEIS.minFaixa) {
      escolha = { modo, ...r }
      break
    }
  }
  const comparaveis = escolha?.sel ?? vendas
  const janelas: Partial<Record<ModoComparacao, number[]>> = { nota: COMPARAVEIS.janelasNota, caracteristicas: COMPARAVEIS.janelasCarac }
  return {
    modo: escolha?.modo ?? "especie",
    janela: escolha ? (janelas[escolha.modo]?.[escolha.passo.i] ?? null) : null,
    faixaNivel: escolha?.passo.faixaNivel ?? null,
    vendasEspecie: vendas.length,
    comparaveis,
    notaMedianaEspecie: medianaSimples(vendas.map((v) => v.nota)),
    moeda: Object.fromEntries(MOEDAS.map((m) => [m, faixaDePreco(comparaveis.filter((v) => v.moeda === m))])) as Record<Moeda, FaixaDePreco>,
  }
}
