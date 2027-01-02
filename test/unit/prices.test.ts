import { describe, expect, it } from "vitest"
import { answer, ENOUGH, train } from "../../src/main/prices/model"
import { type Learned, Prices } from "../../src/main/prices/prices"
import { pack, readSheet, samePerson, unpack } from "../../src/main/prices/sheet"
import type { Asked, Sale } from "../../src/shared/types"

const HEAD = "\uFEFFData;Item;Moeda;Valor unitário;Vendedor;Comprador;Nível;Shiny;Nota;IV total;Potência;Qualidade"

function sale(i: number): Sale {
  return { at: `2027-01-${String((i % 28) + 1).padStart(2, "0")} ${String(Math.floor(i / 28)).padStart(2, "0")}:00`, name: i % 2 ? "Pikachu" : "Bulbasaur", price: 10 + i, level: 100, shiny: false, nota: 0.8, iv: 120, power: 3, quality: 0.9 }
}

function row(one: Sale, seller = "vendedor", buyer = "comprador", coin = "Gemas") {
  return `${one.at};${one.name} Nv ${one.level};${coin};${one.price};${seller};${buyer};${one.level};${one.shiny ? "Sim" : "Não"};${one.nota};${one.iv};${one.power};${one.quality}`
}

const sheet = (sales: Sale[], extra: string[] = []) => [HEAD, ...extra, ...sales.map((one) => row(one))].join("\r\n")

describe("planilha de preços", () => {
  it("lê as colunas, os números em português e tira o Nível do nome", () => {
    const text = `${HEAD}\n2027-01-01 19:12;Pikachu Nv 100;Gemas;1.250,5;ana;bruno;100;Não;0,8;120;3;0,9`
    const { sales, own } = readSheet(text)
    expect(own).toBe(0)
    expect(sales).toEqual([{ at: "2027-01-01 19:12", name: "Pikachu", price: 1250.5, level: 100, shiny: false, nota: 0.8, iv: 120, power: 3, quality: 0.9 }])
  })

  it("aceita vírgula como separador, aspas e números com ponto decimal", () => {
    const text = `Data,Item,Moeda,Valor unitário,Vendedor,Comprador,Nível,Shiny,Nota,IV total,Potência,Qualidade\n2027-01-01 19:12,"Pikachu; Especial Nv 5",Gemas,99.5,ana,bruno,5,Sim,1.2,60,1,0.5`
    const [one] = readSheet(text).sales
    expect(one).toMatchObject({ name: "Pikachu; Especial", price: 99.5, level: 5, shiny: true, nota: 1.2, iv: 60, power: 1, quality: 0.5 })
  })

  it("ignora outras moedas e trocas entre contas da mesma pessoa", () => {
    const text = sheet(
      [sale(1)],
      [
        "2027-01-01 10:00;Pikachu Nv 100;Ouro;50;ana;bruno;100;Não;0,8;120;3;0,9",
        "2027-01-01 11:00;Pikachu Nv 100;Gemas;5;Ana_2;ana1;100;Não;0,8;120;3;0,9",
      ],
    )
    const { sales, own } = readSheet(text)
    expect(sales).toHaveLength(1)
    expect(own).toBe(1)
    expect(samePerson("Ana_2", "ana1")).toBe(true)
    expect(samePerson("ana", "outra")).toBe(false)
  })

  it("explica quando a planilha não serve", () => {
    expect(() => readSheet("Data;Item\n2027-01-01 10:00;Pikachu")).toThrow(/Tabela de preços/)
    expect(() => readSheet(`${HEAD}\n2027-01-01 10:00;Pikachu Nv 100;Ouro;50;a;b;100;Não;0,8;120;3;0,9`)).toThrow(/gemas/)
    expect(() => readSheet(`${HEAD}\n2027-01-01 10:00;Pikachu Nv 100;Gemas;5;Ana_2;ana1;100;Não;0,8;120;3;0,9`)).toThrow(/mesma pessoa/)
    expect(() => readSheet(`${HEAD}\n`)).toThrow(/nenhuma venda/)
  })

  it("guarda e devolve a venda sem perder número nem shiny", () => {
    expect(unpack(pack(sale(3)))).toEqual(sale(3))
    expect(unpack("quebrado")).toBeNull()
    expect(unpack(undefined)).toBeNull()
  })
})

describe("vendas importadas", () => {
  const learned = (sales: Sale[]): Learned => ({
    first: { base: 0, trees: [] },
    second: [{ base: 0, trees: [] }],
    species: {},
    guess: sales.map(() => 0),
    trust: [],
    hit: 0.75,
  })

  it("junta planilhas sem repetir vendas e treina depois de vendas suficientes", async () => {
    const folder = { sales: undefined as unknown, model: undefined as unknown, saved: 0, kept: 0, trained: 0, changes: 0, logs: [] as string[] }
    const prices = new Prices(undefined, {
      save: (data) => (folder.sales = structuredClone(data), folder.saved++),
      load: () => folder.model,
      keep: (data) => (folder.model = structuredClone(data), folder.kept++),
      train: async (all) => (folder.trained++, await Promise.resolve(learned(all))),
      changed: () => folder.changes++,
      log: (text) => folder.logs.push(text),
    })

    const before = Array.from({ length: 10 }, (_, i) => sale(i))
    expect(prices.add([sheet(before)])).toBe(10)
    expect(prices.add([sheet(before)])).toBe(0)
    expect(prices.state()).toMatchObject({ step: "few", sales: 10, enough: ENOUGH })
    expect(folder.trained).toBe(0)

    const many = Array.from({ length: ENOUGH }, (_, i) => sale(i))
    // A venda repetida entre as duas planilhas conta uma vez só.
    expect(prices.add([sheet(many)])).toBe(ENOUGH - 10)
    await prices.done()
    expect(folder.trained).toBe(1)
    expect(folder.kept).toBe(1)
    expect(folder.saved).toBe(3)
    expect(prices.state()).toMatchObject({ step: "ready", sales: ENOUGH, hit: 0.75 })
    const times = many.map((one) => one.at).sort()
    expect(prices.state().from).toBe(times[0])
    expect(prices.state().to).toBe(times.at(-1))

    const species = prices.species()
    expect(species.names).toEqual(["Bulbasaur", "Pikachu"])
    expect(species.ranges.level).toEqual([100, 100])

    const asked: Asked = { name: "Pikachu", shiny: false, level: 100, nota: 0.8, iv: 120, power: 3, quality: 0.9 }
    const quote = prices.quote(asked)
    expect(quote).not.toBeNull()
    expect(quote!.same).toBe(ENOUGH / 2)
    expect(quote!.similar).toHaveLength(5)
    expect(quote!.price).toBeGreaterThanOrEqual(2)
    expect(quote!.chance).toBeGreaterThanOrEqual(0)

    // Um arquivo estragado não altera o que já foi aprendido.
    expect(() => prices.add(["_"])).toThrow(/Tabela de preços/)
    expect(prices.state()).toMatchObject({ step: "ready", sales: ENOUGH, hit: 0.75 })
  })

  it("reaproveita o modelo guardado ao abrir o app", async () => {
    let model: unknown
    let saved: unknown
    let trained = 0
    const options = {
      save: (data: unknown) => (saved = structuredClone(data)),
      load: () => model,
      keep: (data: unknown) => (model = data),
      train: async (all: Sale[]) => (trained++, await Promise.resolve(learned(all))),
      changed: () => {},
      log: () => {},
    }
    const first = new Prices(undefined, options)
    first.add([sheet(Array.from({ length: ENOUGH }, (_, i) => sale(i)))])
    await first.done()
    expect(trained).toBe(1)
    const kept = model
    // O estado guardado mantém o acerto e não precisa treinar de novo ao abrir.
    const again = new Prices(saved, { ...options, load: () => kept })
    again.start()
    await again.done()
    expect(trained).toBe(1)
    expect(again.state().hit).toBe(0.75)
    expect(again.quote({ name: "Pikachu", shiny: false, level: 100, nota: 0.8, iv: 120, power: 3, quality: 0.9 })).not.toBeNull()
  })
})

describe("modelo de preço", () => {
  it("aprende uma regra simples e devolve preço, faixa e chance", () => {
    const sales: Sale[] = Array.from({ length: 120 }, (_, i) => ({
      at: `2027-01-${String((i % 28) + 1).padStart(2, "0")} 12:${String(i % 60).padStart(2, "0")}`,
      name: i % 2 ? "Pikachu" : "Bulbasaur",
      price: Math.round(20 + (i % 20) * 5 + (i % 2 ? 10 : 0)),
      level: 50 + (i % 20),
      shiny: i % 7 === 0,
      nota: 0.5 + (i % 5) * 0.1,
      iv: 60 + (i % 10) * 5,
      power: 1 + (i % 5),
      quality: 0.4 + (i % 5) * 0.1,
    }))
    const model = train(sales)
    expect(model.hit).toBeGreaterThanOrEqual(0)
    expect(model.hit).toBeLessThanOrEqual(1)
    expect(model.sales).toHaveLength(120)
    const asked: Asked = { name: "Pikachu", shiny: false, level: 60, nota: 0.8, iv: 90, power: 3, quality: 0.7 }
    const result = answer(model, asked)
    expect(result.price).toBeGreaterThanOrEqual(2)
    expect(result.low).toBeLessThanOrEqual(result.price)
    expect(result.high).toBeGreaterThanOrEqual(result.price)
    expect(result.chance).toBeGreaterThanOrEqual(0)
    expect(result.chance).toBeLessThanOrEqual(1)
  })
})
