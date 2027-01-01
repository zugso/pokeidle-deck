import { describe, expect, it } from "vitest"
import { channelName, choose, readPoints } from "../../src/main/lives/rules"
import { Totals } from "../../src/main/lives/totals"

describe("nome do canal", () => {
  it("aceita nome, @ e link", () => {
    for (const text of ["lia", " @Lia ", "https://www.twitch.tv/Lia", "twitch.tv/lia/videos?x=1", "https://m.twitch.tv/lia"]) expect(channelName("twitch", text)).toBe("lia")
    expect(channelName("kick", "https://kick.com/Canal-Teste")).toBe("canal-teste")
  })
  it("recusa outro site, página que não é canal e nome estranho", () => {
    for (const text of ["", "https://kick.com/lia", "https://twitch.tv.mau.io/lia", "https://www.twitch.tv/", "https://www.twitch.tv/directory", "a b", "../x", "x".repeat(60), "javascript:alert(1)"]) expect(channelName("twitch", text)).toBeNull()
    expect(channelName("kick", "https://www.twitch.tv/lia")).toBeNull()
  })
})

describe("saldo", () => {
  it.each([["40", 40], ["0", 0], ["1.234", 1234], ["1,234", 1234], ["12.345.678", 12345678], ["12,3 mil", 12300], ["1.2K", 1200], ["1,5 mi", 1500000], ["2M", 2000000], ["750 ", 750]])("%s", (text, value) => expect(readPoints(text)).toBe(value))
  it.each([[""], ["abc"], [null], [undefined], ["+10"], ["12 pontos hoje"]])("não inventa: %s", (text) => expect(readPoints(text)).toBeNull())
})

describe("fila", () => {
  const one = (name: string, live: boolean | null = true, restUntil = 0) => ({ name, live, restUntil })
  it("os dois primeiros ao vivo, na ordem da pessoa", () => {
    expect(choose([one("a", false), one("b"), one("c"), one("d")], 100)).toEqual(["b", "c"])
  })
  it("quem está na vez continua, e quem entra ao vivo depois vai para a fila", () => {
    expect(choose([one("a"), one("b"), one("c")], 100, 2, ["b", "c"])).toEqual(["b", "c"])
    expect(choose([one("a"), one("b", false), one("c")], 100, 2, ["b", "c"])).toEqual(["c", "a"])
    expect(choose([one("a"), one("b"), one("c")], 100, 1, ["c", "b"])).toEqual(["c"])
    expect(choose([one("a"), one("b")], 100, 0, ["a"])).toEqual([])
  })
  it("quem descansa ou ninguém sabe se está ao vivo fica de fora", () => {
    expect(choose([one("a", true, 200), one("b", null), one("c"), one("d", true, 100)], 100)).toEqual(["c", "d"])
    expect(choose([], 0)).toEqual([])
  })
})

describe("totais", () => {
  const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime()
  const fresh = (saved?: unknown) => {
    const box: { saved?: unknown } = {}
    return { totals: new Totals(saved, (data) => (box.saved = structuredClone(data))), box }
  }
  it("separa por plataforma, canal e dia", () => {
    const { totals } = fresh()
    totals.add("twitch", "lia", { points: 10, watched: 60_000 }, at(1, 23))
    totals.add("twitch", "lia", { points: 5, chests: 1 }, at(2, 0))
    totals.add("twitch", "outro", { points: 7 }, at(2))
    totals.add("kick", "lia", { points: 100 }, at(2))
    expect(totals.sum("twitch", 1, at(2))).toEqual({ points: 12, chests: 1, watched: 0 })
    expect(totals.sum("twitch", 1, at(2), "lia")).toEqual({ points: 5, chests: 1, watched: 0 })
    expect(totals.sum("twitch", 7, at(7))).toEqual({ points: 22, chests: 1, watched: 60_000 })
    expect(totals.sum("twitch", 7, at(8))).toEqual({ points: 12, chests: 1, watched: 0 })
  })
  it("guarda 90 dias e volta igual", () => {
    const { totals, box } = fresh()
    totals.add("kick", "a", { points: 1 }, at(1))
    totals.add("kick", "a", { points: 2 }, at(1 + 89))
    totals.flush()
    expect(fresh(box.saved).totals.sum("kick", 90, at(90))).toMatchObject({ points: 3 })
    totals.add("kick", "a", { points: 4 }, at(1 + 90))
    totals.flush()
    expect(fresh(box.saved).totals.sum("kick", 400, at(91))).toMatchObject({ points: 6 })
  })
  it("dados estragados não derrubam nem viram número errado", () => {
    for (const bad of [null, 3, [], { days: 1 }, { days: { "2027-01-01": { kick: { a: { points: "9", chests: -1, watched: null } }, x: 1 } } }]) expect(fresh(bad).totals.sum("kick", 7, at(1))).toEqual({ points: 0, chests: 0, watched: 0 })
  })
})
