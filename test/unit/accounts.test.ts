import { describe, expect, it } from "vitest"
import { Accounts } from "../../src/main/accounts"
import type { Saved } from "../../src/shared/types"

const fresh = (saved?: unknown) => {
  const log: Saved[] = []
  return { list: new Accounts(saved, (state) => log.push(structuredClone(state))), log }
}

describe("contas", () => {
  it("aceita quatro e recusa a quinta", () => {
    const { list } = fresh()
    for (let n = 0; n < 4; n++) list.add("")
    expect(() => list.add("")).toThrow("O PokeIdle permite até 4 contas por pessoa.")
    expect(list.state().accounts.map((one) => one.name)).toEqual(["Conta 1", "Conta 2", "Conta 3", "Conta 4"])
  })
  it("não repete o nome automático de uma conta que ficou", () => {
    const { list } = fresh()
    const first = list.add("")
    list.add("")
    list.remove(first.id)
    expect(list.add("").name).toBe("Conta 1")
  })
  it("limpa e corta o nome", () => {
    const { list } = fresh()
    expect(list.add(`  a \n b ${"x".repeat(80)}`).name).toBe(`a b ${"x".repeat(36)}`)
    const { id } = list.add("Farm")
    list.rename(id, " Farm  2 ")
    expect(list.state().accounts[1].name).toBe("Farm 2")
  })
  it("conta nova ocupa um espaço vazio antes de tomar o ativo", () => {
    const { list } = fresh()
    list.setLayout(2)
    const a = list.add(""), b = list.add(""), c = list.add("")
    expect(list.visible()).toEqual([a.id, c.id])
    list.activate(0)
    list.show(b.id)
    expect(list.visible()).toEqual([b.id, c.id])
  })
  it("mostrar uma conta que já está na grade só ativa o espaço dela", () => {
    const { list } = fresh()
    list.setLayout(2)
    const a = list.add(""), b = list.add("")
    list.show(a.id)
    expect(list.state().active).toBe(0)
    expect(list.visible()).toEqual([a.id, b.id])
  })
  it("diminuir a grade mantém a conta ativa visível", () => {
    const { list } = fresh()
    list.setLayout(4)
    const all = [1, 2, 3, 4].map(() => list.add(""))
    list.show(all[3].id)
    list.setLayout(1)
    expect(list.visible()).toEqual([all[3].id])
    list.setLayout(4)
    expect([...list.visible()].sort()).toEqual(all.map((one) => one.id).sort())
  })
  it("aumentar a grade preenche os espaços com contas que estavam fora", () => {
    const { list } = fresh()
    const a = list.add(""), b = list.add("")
    list.setLayout(2)
    expect([...list.visible()].sort()).toEqual([a.id, b.id].sort())
  })
  it("remover tira a conta dos espaços", () => {
    const { list } = fresh()
    const a = list.add("")
    list.remove(a.id)
    expect(list.state()).toMatchObject({ accounts: [], slots: [null, null, null, null] })
  })
  it("muda a ordem sem passar das pontas", () => {
    const { list } = fresh()
    const a = list.add("a"), b = list.add("b")
    list.move(a.id, -1)
    list.move(a.id, 1)
    list.move(a.id, 1)
    expect(list.state().accounts.map((one) => one.id)).toEqual([b.id, a.id])
  })
  it("guarda a cada mudança e volta igual", () => {
    const { list, log } = fresh()
    const a = list.add("a")
    list.patch(a.id, { muted: true })
    expect(fresh(log.at(-1)).list.state()).toEqual(list.state())
  })
  it("usa o nick do jogo até a pessoa escolher um nome", () => {
    const { list } = fresh()
    const { id } = list.add("")
    expect(list.nick(id, "  Ash_Ketchum ")).toBe(true)
    expect(list.state().accounts[0]).toMatchObject({ name: "Ash_Ketchum", auto: true })
    expect(list.nick(id, "Ash_Ketchum")).toBe(false)
    list.rename(id, "Principal")
    expect(list.nick(id, "Ash_Ketchum")).toBe(false)
    expect(list.state().accounts[0]).toMatchObject({ name: "Principal", auto: false })
  })
  it("apagar o nome volta ao automático", () => {
    const { list } = fresh()
    const { id } = list.add("Farm")
    expect(list.state().accounts[0].auto).toBe(false)
    list.rename(id, "   ")
    expect(list.state().accounts[0]).toMatchObject({ name: "Conta 1", auto: true })
    expect(list.nick(id, "Misty")).toBe(true)
  })
  it("ignora um nick que não serve", () => {
    const { list } = fresh()
    const { id } = list.add("")
    for (const bad of [null, undefined, 7, "", "  ", {}]) expect(list.nick(id, bad)).toBe(false)
    expect(list.nick("naoexiste", "x")).toBe(false)
    expect(list.state().accounts[0].name).toBe("Conta 1")
  })
  it("contas guardadas antes desta versão: só o nome de fábrica é automático", () => {
    const { list } = fresh({ accounts: [{ id: "abcdef01", name: "Conta 1" }, { id: "abcdef02", name: "Farm" }] })
    expect(list.state().accounts.map((one) => one.auto)).toEqual([true, false])
  })
  it("arrasta uma conta para outra posição", () => {
    const { list } = fresh()
    const [a, b, c] = ["a", "b", "c"].map((name) => list.add(name).id)
    const order = () => list.state().accounts.map((one) => one.id)
    list.place(a, 2)
    expect(order()).toEqual([b, c, a])
    list.place(a, 0)
    expect(order()).toEqual([a, b, c])
    list.place(a, 99)
    list.place(b, Number.NaN)
    expect(order()).toEqual([b, c, a])
  })
  it("conserta dados estragados e nunca passa de quatro", () => {
    for (const bad of [null, 7, "x", [], {}, { accounts: "x" }, { accounts: [null, { id: 3 }], layout: 9, slots: 1, active: -2 }]) {
      expect(fresh(bad).list.state()).toEqual({ accounts: [], layout: 1, slots: [null, null, null, null], active: 0 })
    }
    const accounts = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `abcdef0${n}`, name: `c${n}` }))
    const { list } = fresh({ accounts: [...accounts.slice(0, 1), accounts[0], ...accounts.slice(1)], layout: 4, slots: ["abcdef01", "abcdef01", "nada", "abcdef06"], active: 3 })
    expect(list.state().accounts.map((one) => one.id)).toEqual(["abcdef01", "abcdef02", "abcdef03", "abcdef04"])
    expect(new Set(list.visible()).size).toBe(list.visible().length)
  })
  it("recusa um identificador que serviria para sair da pasta de dados", () => {
    expect(fresh({ accounts: [{ id: "../../x", name: "x" }] }).list.state().accounts).toEqual([])
  })
})
