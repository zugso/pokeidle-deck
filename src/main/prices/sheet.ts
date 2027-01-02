import type { Sale } from "../../shared/types"

const COLUMNS = ["Data", "Item", "Moeda", "Valor unitário", "Vendedor", "Comprador", "Nível", "Shiny", "Nota", "IV total", "Potência", "Qualidade"]
const AT = /^\d{4}-\d\d-\d\d \d\d:\d\d/

/** Uma linha de planilha. Um texto entre aspas pode ter o separador dentro. */
function split(line: string, by: string): string[] {
  const out: string[] = []
  let text = ""
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const one = line[i]
    if (one === '"' && quoted && line[i + 1] === '"') (text += one), i++
    else if (one === '"') quoted = !quoted
    else if (one === by && !quoted) out.push(text), (text = "")
    else text += one
  }
  return [...out, text]
}

/** "1.234,5" e "1234.5" são o mesmo número. */
const number = (text: string) => (text.trim() === "" ? NaN : Number(text.includes(",") ? text.replaceAll(".", "").replace(",", ".") : text))

/** O nick sem os números e sinais das pontas: quem tem várias contas costuma mudar só isso. */
const stem = (nick: string) => nick.toLowerCase().replace(/^[\d_\W]+/, "").replace(/[\d_\W]+$/, "")
/** Quem passa um Pokémon para outra conta sua põe qualquer preço, e isso estragaria a conta. */
export function samePerson(seller: string, buyer: string): boolean {
  const [a, b] = [stem(seller), stem(buyer)]
  if (Math.min(a.length, b.length) < 3) return false
  return a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))
}

export function readSheet(text: string): { sales: Sale[]; /** Trocas entre contas da mesma pessoa. */ own: number } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim())
  const head = lines.shift() ?? ""
  const by = head.split(";").length >= head.split(",").length ? ";" : ","
  const titles = split(head, by).map((one) => one.trim())
  const where = COLUMNS.map((title) => titles.indexOf(title))
  if (where.includes(-1)) throw new Error("Esta não é a planilha de Pokémon do jogo. Na Tabela de preços, escolha Pokémon e Gemas antes de exportar.")
  const sales: Sale[] = []
  let own = 0
  let other = 0
  for (const line of lines) {
    const cells = split(line, by)
    const [at, item, coin, price, seller, buyer, level, shiny, nota, iv, power, quality] = where.map((i) => (cells[i] ?? "").trim())
    if (!/^gemas?$/i.test(coin)) {
      other++
      continue
    }
    const sale: Sale = { at: at.slice(0, 16), name: item.replace(/ Nv [\d.]+.*$/, ""), price: number(price), level: number(level), shiny: shiny !== "" && !/^n[ãa]o$/i.test(shiny), nota: number(nota), iv: number(iv), power: number(power), quality: number(quality) }
    if (!valid(sale)) continue
    if (samePerson(seller, buyer)) own++
    else sales.push(sale)
  }
  if (!sales.length) throw new Error(other ? "Esta planilha não é de vendas em gemas. Na Tabela de preços, escolha Gemas antes de exportar." : own ? "Esta planilha só tem trocas entre contas da mesma pessoa." : "Esta planilha não tem nenhuma venda de Pokémon.")
  return { sales, own }
}

export const valid = (one: Sale) => AT.test(one.at) && one.name.length > 0 && one.name.length <= 60 && [one.price, one.level, one.nota, one.iv, one.power, one.quality].every((value) => Number.isFinite(value) && value > 0)

/** Uma venda por linha, para o arquivo ficar pequeno. */
export const pack = (one: Sale) => [one.at, one.name, one.price, one.level, one.shiny ? 1 : 0, one.nota, one.iv, one.power, one.quality].join("|")
export function unpack(line: unknown): Sale | null {
  if (typeof line !== "string") return null
  const [at, name, price, level, shiny, nota, iv, power, quality] = line.split("|")
  const sale: Sale = { at: at ?? "", name: name ?? "", price: Number(price), level: Number(level), shiny: shiny === "1", nota: Number(nota), iv: Number(iv), power: Number(power), quality: Number(quality) }
  return valid(sale) ? sale : null
}
