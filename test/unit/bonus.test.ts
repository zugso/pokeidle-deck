import { describe, expect, it } from "vitest"
import { pick, readPacks } from "../../src/main/lives/bonus"
import { TWITCH_PACKS } from "../../src/main/lives/redeem"
import { channelNames } from "../../src/main/lives/rules"
import { Totals } from "../../src/main/lives/totals"

const reward = (title: string, cost: number, more = {}) => ({ id: title, title, cost, is_enabled: true, is_paused: false, is_user_input_required: false, ...more })
const real = { data: [reward("Bônus +15% XP PokeIdle", 200), reward("Bônus de +15% Capture Boost", 500), reward("Bônus +15% XP PokeIdle (3h)", 600), reward("Bônus de +15% Shiny Boost", 1000), reward("Bônus +15% XP PokeIdle (10h)", 2000), reward("+10% XP no LoL Idle", 50), reward("Hidrate-se", 100)] }

describe("bônus do PokeIdle", () => {
  it("lê os pacotes de um canal oficial e ignora os de outros jogos", () => {
    expect(readPacks(real)).toEqual([
      { kind: "xp", hours: 1, cost: 200, title: "Bônus +15% XP PokeIdle", on: true },
      { kind: "capture", hours: 1, cost: 500, title: "Bônus de +15% Capture Boost", on: true },
      { kind: "xp", hours: 3, cost: 600, title: "Bônus +15% XP PokeIdle (3h)", on: true },
      { kind: "shiny", hours: 1, cost: 1000, title: "Bônus de +15% Shiny Boost", on: true },
      { kind: "xp", hours: 10, cost: 2000, title: "Bônus +15% XP PokeIdle (10h)", on: true },
    ])
  })
  it("um canal sem o bônus de XP do PokeIdle não é oficial", () => {
    expect(readPacks({ data: [reward("Shiny Boost", 10), reward("+10% XP no LoL Idle", 50)] })).toEqual([])
    for (const bad of [null, {}, { data: 1 }, { data: [null, { title: 3 }, reward("Bônus +15% XP PokeIdle", 0), reward("Bônus +15% XP PokeIdle", -5)] }]) expect(readPacks(bad)).toEqual([])
  })
  it("os preços da Twitch, com os nomes que aparecem na tela", () => {
    expect(TWITCH_PACKS.filter((one) => one.kind === "xp").map((one) => [one.title, one.cost])).toEqual([["Bônus +15% XP PokeIdle", 300], ["Bônus +15% XP PokeIdle (3h)", 900], ["Bônus +15% XP PokeIdle (5h)", 1500], ["Bônus +15% XP PokeIdle (10h)", 3000]])
    expect(pick(TWITCH_PACKS, "xp", 590, 0, 24)?.hours).toBe(1)
  })
  it("marca o que está desligado ou pede texto", () => {
    const packs = readPacks({ data: [reward("Bônus +15% XP PokeIdle", 200, { is_enabled: false }), reward("Bônus +15% XP PokeIdle (3h)", 600, { is_paused: true }), reward("Bônus +15% XP PokeIdle (5h)", 1000, { is_user_input_required: true })] })
    expect(packs.map((one) => one.on)).toEqual([false, false, false])
  })
  it("escolhe o maior pacote que cabe no saldo, na reserva e no limite do dia", () => {
    const packs = readPacks(real)
    const hours = (points: number, keep = 0, left = 24, kind: "xp" | "shiny" = "xp") => pick(packs, kind, points, keep, left)?.hours ?? null
    expect([hours(199), hours(200), hours(1999), hours(2000), hours(9000)]).toEqual([null, 1, 3, 10, 10])
    expect([hours(2000, 1), hours(2000, 1500), hours(2000, 1900)]).toEqual([3, 1, null])
    expect([hours(9000, 0, 9), hours(9000, 0, 2), hours(9000, 0, 0)]).toEqual([3, 1, null])
    expect([hours(999, 0, 24, "shiny"), hours(1000, 0, 24, "shiny")]).toEqual([null, 1])
    expect(pick(readPacks({ data: [reward("Bônus +15% XP PokeIdle", 200, { is_enabled: false })] }), "xp", 900, 0, 24)).toBeNull()
  })
})

describe("vários canais de uma vez", () => {
  it("separa por espaço, vírgula ou linha, sem repetir", () => {
    expect(channelNames("kick", "axt, Rakin\nhttps://kick.com/cogu  @axt")).toEqual({ names: ["axt", "rakin", "cogu"], bad: [] })
    expect(channelNames("kick", "axt https://twitch.tv/x ??")).toEqual({ names: ["axt"], bad: ["https://twitch.tv/x", "??"] })
    expect(channelNames("kick", "  ")).toEqual({ names: [], bad: [] })
  })
})

describe("histórico de pontos", () => {
  const at = (day: number) => new Date(2027, 0, day, 12).getTime()
  const totals = new Totals(undefined, () => {})
  totals.add("kick", "a", { points: 100, watched: 60_000 }, at(1))
  totals.add("kick", "b", { points: 300, chests: 1 }, at(1))
  totals.add("kick", "a", { points: 50 }, at(3))
  totals.add("twitch", "a", { points: 999 }, at(3))
  it("um item por dia, com os dias vazios", () => {
    const { days } = totals.report("kick", 4, at(4))
    expect(days.map((one) => one.points)).toEqual([400, 0, 50, 0])
    expect(days[0]).toMatchObject({ day: "2027-01-01", chests: 1, watched: 60_000, top: { name: "b", points: 300 } })
    expect(days[1].top).toBeNull()
  })
  it("os canais que mais renderam no período", () => {
    expect(totals.report("kick", 4, at(4)).channels).toEqual([{ name: "b", points: 300 }, { name: "a", points: 150 }])
    expect(totals.report("kick", 2, at(4)).channels).toEqual([{ name: "a", points: 50 }])
  })
})
