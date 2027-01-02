// Números no formato do precificador (pt-BR): inteiro, compacto e nota com três casas.
const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 })
const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 })

export const num = (n: number) => (Number.isFinite(n) ? inteiro.format(n) : "—")
export const curto = (n: number | null | undefined) => (n != null && Number.isFinite(n) ? compacto.format(n) : "—")
export const nota3 = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }))

/** Gemas no jeito da tabela: 42000 → "42k", 5079 → "5,1k". */
export const k = (g: number) => `${(g / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k`
export const comSinal = (g: number) => (g < 0 ? `−${k(-g)}` : `+${k(g)}`)
export const diaMes = (em: number) => new Date(em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
export const porcento = (w: number) => `±${Math.round(w * 100)}%`
export const vendas = (n: number) => `${num(n)} venda${n === 1 ? "" : "s"}`
