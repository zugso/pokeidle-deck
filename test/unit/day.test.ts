import { describe, expect, it } from "vitest"
import { History } from "../../src/main/history"
import { type Day, group, headline, lasted, moment, sentence } from "../../src/shared/day"

const at = (hour: number, minute = 0, day = 1, second = 0) => new Date(2027, 0, day, hour, minute, second).getTime()
const MIN = 60_000
const fresh = (saved?: unknown) => {
  const box: { saved?: unknown } = {}
  return { past: new History(saved, (data) => (box.saved = structuredClone(data))), box }
}
const run = (past: History, lane: string, from: number, to: number, label = "", name = "Ana") => {
  for (let now = from; now <= to; now += 30_000) past.touch(lane, label, name, now)
}

describe("histórico", () => {
  it("junta o tempo seguido e separa depois de um intervalo", () => {
    const { past } = fresh()
    run(past, "account:a", at(7), at(8))
    run(past, "account:a", at(8, 2), at(9))
    run(past, "account:a", at(10), at(11))
    expect(past.day(0, at(12)).lanes).toEqual([{ key: "account:a", name: "Ana", spans: [{ label: "", from: at(7), to: at(9) }, { label: "", from: at(10), to: at(11) }] }])
  })
  it("duas lives ao mesmo tempo e canais diferentes não se misturam", () => {
    const { past } = fresh()
    run(past, "twitch", at(7), at(8), "lia", "Twitch")
    run(past, "twitch", at(7), at(8), "bia", "Twitch")
    expect(past.day(0, at(12)).lanes[0].spans.map((one) => one.label)).toEqual(["lia", "bia"])
  })
  it("corta na meia-noite e mostra o dia certo", () => {
    const { past } = fresh()
    run(past, "account:a", at(23, 0, 1), at(1, 0, 2))
    past.note({ kind: "chest", lane: "twitch", who: "lia", at: at(23, 30, 1) })
    expect(past.day(0, at(12, 0, 2)).lanes[0].spans).toEqual([{ label: "", from: at(0, 0, 2), to: at(1, 0, 2) }])
    const before = past.day(1, at(12, 0, 2))
    expect(before.lanes[0].spans).toEqual([{ label: "", from: at(23, 0, 1), to: at(0, 0, 2) }])
    expect(before.events).toHaveLength(1)
    expect(before).toMatchObject({ start: at(0, 0, 1), end: at(0, 0, 2), now: null, oldest: 1 })
  })
  it("uma queda guarda quando voltou, e só a primeira conta", () => {
    const { past } = fresh()
    past.fell("account:a", "Ana", "offline", at(11, 24))
    past.fell("account:a", "Ana", "offline", at(11, 24, 1, 5))
    past.back("account:a", at(11, 24, 1, 12))
    past.back("account:a", at(12))
    expect(past.day(0, at(13)).events).toEqual([{ kind: "fall", lane: "account:a", who: "Ana", why: "offline", at: at(11, 24), back: at(11, 24, 1, 12) }])
  })
  it("fechar a conta encerra a queda, e a próxima é outra", () => {
    const { past, box } = fresh()
    past.fell("account:a", "Ana", "offline", at(11))
    past.ended("account:a", at(11, 30))
    past.back("account:a", at(16))
    past.fell("account:a", "Ana", "crash", at(17))
    expect(past.day(0, at(18)).events.map(({ back, ended }) => [back, ended])).toEqual([[undefined, at(11, 30)], [undefined, undefined]])
    // O computador desligou no meio da segunda: ao abrir de novo, ela já terminou.
    past.touch("twitch", "lia", "", at(17, 20))
    past.flush()
    const later = fresh(box.saved).past
    later.back("account:a", at(9, 0, 2))
    expect(later.day(1, at(9, 0, 2)).events.at(-1)).toMatchObject({ ended: at(17, 20) })
    expect(later.day(1, at(9, 0, 2)).events.at(-1)?.back).toBeUndefined()
  })
  it("uma conta removida não deixa rastro, e o resto fica", () => {
    const past = new History(undefined, () => {})
    const now = new Date(2027, 0, 5, 12).getTime()
    past.touch("account:a", "", "Ana", now)
    past.touch("account:b", "", "Conta 2", now)
    past.touch("twitch", "lia", "", now)
    past.fell("account:b", "Conta 2", "crash", now)
    past.only(["a"])
    const day = past.day(0, now)
    expect(day.lanes.map((one) => one.key)).toEqual(["account:a", "twitch"])
    expect(day.events).toEqual([])
  })
  it("só o tempo rodando não grava a cada minuto", () => {
    let saves = 0
    const past = new History(undefined, () => saves++)
    for (let minute = 0; minute < 10; minute++) (past.touch("account:a", "", "Ana", at(7, minute)), past.flush(at(7, minute)))
    expect(saves).toBe(2)
    past.note({ kind: "chest", lane: "twitch", who: "x", at: at(7, 10) })
    past.flush(at(7, 10))
    past.touch("account:a", "", "Ana", at(7, 11))
    past.flush()
    expect(saves).toBe(4)
  })
  it("guarda 30 dias, volta igual e aguenta dados estragados", () => {
    const { past, box } = fresh()
    run(past, "account:a", at(7, 0, 1), at(8, 0, 1))
    past.note({ kind: "app", lane: "app", who: "", at: at(7, 0, 1) })
    past.flush()
    expect(fresh(box.saved).past.day(0, at(9)).lanes).toHaveLength(1)
    past.touch("account:a", "", "Ana", new Date(2027, 1, 5).getTime())
    past.flush()
    expect(JSON.stringify(box.saved)).not.toContain(String(at(7, 0, 1)))
    for (const bad of [null, 3, [], { spans: 1, events: [null, { at: "x" }] }, { spans: [{ lane: 1 }], events: {} }]) expect(fresh(bad).past.day(0, at(9))).toMatchObject({ lanes: [], events: [] })
  })
})

describe("frases", () => {
  it("horários e durações como se fala", () => {
    expect([moment(at(7, 12)), moment(at(0, 5)), moment(at(18))]).toEqual(["7h12", "0h05", "18h"])
    expect([1000, 12_000, MIN, 5 * MIN, 60 * MIN, 125 * MIN].map(lasted)).toEqual(["1 segundo", "12 segundos", "1 minuto", "5 minutos", "1 hora", "2 h 05 min"])
  })
  const day = (more: Partial<Day> = {}): Day => ({ start: at(0), end: at(0, 0, 2), now: at(12), oldest: 0, lanes: [], events: [], gains: { twitch: { points: 0, chests: 0, watched: 0 }, kick: { points: 0, chests: 0, watched: 0 } }, ...more })
  const lane = (key: string, from: number, to: number) => ({ key, name: key, spans: [{ label: "", from, to }] })
  const one = (id: string, status = "open", open = true) => ({ id, name: id.toUpperCase(), status, open }) as never
  const fall = (back?: number, minute = 24) => ({ kind: "fall" as const, lane: "account:a", who: "A", why: "offline" as const, at: at(11, minute), back })

  it("tudo bem", () => {
    const today = day({ lanes: [lane("account:a", at(7), at(12)), lane("account:b", at(7, 12), at(12))] })
    expect(headline(today, [one("a"), one("b")], null)).toEqual({ title: "Tudo rodando desde 7h12", text: "Nenhuma conta caiu hoje." })
  })
  it("quem atravessou a meia-noite rodou o dia todo", () => {
    expect(headline(day({ lanes: [lane("account:a", at(0), at(12))] }), [one("a")], null).title).toBe("Tudo rodando o dia todo")
  })
  it("à 1h e às 2h", () => {
    const say = (hour: number, minute = 0) => headline(day({ events: [{ ...fall(), at: at(hour, minute), back: at(hour, minute, 1, 5) }] }), [one("a")], null).text
    expect([say(0, 5), say(1, 24), say(2), say(13)].map((text) => text.slice(0, text.indexOf(" e ")))).toEqual(["A caiu à 0h05", "A caiu à 1h24", "A caiu às 2h", "A caiu às 13h"])
  })
  it("uma queda e várias quedas. Os baús ficam no resumo do farm", () => {
    const today = (events: Day["events"], chests = 0) => day({ lanes: [lane("account:a", at(7), at(12))], events: [...events, ...Array.from({ length: chests }, (_, i) => ({ kind: "chest" as const, lane: "twitch", who: "lia", at: at(8, i) }))] })
    expect(headline(today([fall(at(11, 24, 1, 12))], 9), [one("a")], null).text).toBe("A caiu às 11h24 e voltou em 12 segundos.")
    expect(headline(today([fall(at(11, 25)), fall(at(11, 31), 30)], 1), [one("a")], null).text).toBe("Houve 2 quedas, e as contas voltaram.")
  })
  it("com problema, fechadas, abrindo e sem contas", () => {
    expect(headline(day(), [one("a", "error"), one("b")], null).title).toBe("A está com problema")
    expect(headline(day(), [one("a", "error"), one("b", "error")], null).title).toBe("2 contas estão com problema")
    expect(headline(day(), [one("a"), one("b", "closed", false)], null).title).toBe("1 de 2 contas rodando")
    expect(headline(day(), [one("a", "closed", false)], null).title).toBe("Nenhuma conta aberta")
    expect(headline(day(), [one("a", "loading"), one("b")], null).title).toBe("Abrindo as contas")
    expect(headline(day(), [one("a")], "O login da Twitch expirou. Entre de novo.").text).toBe("Nenhuma conta caiu hoje. O login da Twitch expirou. Entre de novo.")
  })
  it("um dia que passou", () => {
    const past = (more: Partial<Day>) => headline(day({ now: null, ...more }), [one("a")], null)
    expect(past({ lanes: [lane("account:a", at(1), at(18, 30)), lane("account:b", at(1), at(2)), lane("twitch", at(0), at(23))] }).title).toBe("17 h 30 min de jogo")
    expect(past({}).title).toBe("Nenhuma conta rodou nesse dia")
    expect(past({ events: [fall()] }).text).toBe("A caiu às 11h24 e não voltou.")
  })
  it("junta baús seguidos do mesmo canal", () => {
    const chest = (minute: number, who = "lia") => ({ kind: "chest" as const, lane: "twitch", who, at: at(10, minute) })
    const rows = group([chest(1), chest(5), chest(9), { kind: "live", lane: "twitch", who: "bia", at: at(10, 20) }, chest(30)])
    expect(rows.map((row) => row.events.length)).toEqual([1, 1, 3])
    expect(rows.map((row) => sentence(row, at(12)))).toEqual([
      { strong: "Baú coletado", text: "no canal lia" },
      { strong: "bia entrou ao vivo", text: "na Twitch" },
      { strong: "3 baús coletados", text: "no canal lia, desde 10:01" },
    ])
  })
  it("junta avisos iguais que se repetem", () => {
    const call = (hour: number, who = "A Kick pediu uma verificação de humano.") => ({ kind: "call" as const, lane: "kick", who, at: at(hour) })
    const rows = group([call(1), call(2), call(3), call(4, "Outro.")])
    expect(rows.map((row) => row.events.length)).toEqual([1, 3])
    expect(sentence(rows[1], at(12)).text).toBe("A Kick pediu uma verificação de humano. O aviso se repete desde 01:00.")
  })
  it("junta aberturas seguidas do app", () => {
    const opened = (minute: number) => ({ kind: "app" as const, lane: "app", who: "4", at: at(10, minute) })
    const rows = group([opened(1), opened(5), { ...fall(), at: at(10, 20) }, opened(50)])
    expect(rows.map((row) => row.events.length)).toEqual([1, 1, 2])
    expect(sentence(rows[2], null)).toEqual({ strong: "Zugso Deck aberto", text: "com 4 contas. Foram 2 vezes desde 10:01" })
  })
  it("conta cada acontecimento", () => {
    const say = (event: Day["events"][number], now: number | null = at(12)) => Object.values(sentence({ events: [event] }, now)).join(" ")
    expect(say(fall(at(11, 27)))).toBe("A ficou sem conexão e voltou em 3 minutos")
    expect(say({ ...fall(), why: "hung" })).toBe("A parou de responder e ainda não voltou")
    expect(say({ ...fall(), why: "crash" }, null)).toBe("A fechou sozinha e não voltou")
    expect(say({ ...fall(), ended: at(11, 50) })).toBe("A ficou sem conexão e foi fechada antes de voltar")
    expect(say({ kind: "end", lane: "kick", who: "eva", at: 1 })).toBe("eva encerrou a live na Kick")
    expect(say({ kind: "call", lane: "twitch", who: "O login da Twitch expirou. Entre de novo.", at: 1 })).toBe("Farm da Twitch parado. O login da Twitch expirou. Entre de novo.")
    expect(say({ kind: "app", lane: "app", who: "4", at: 1 })).toBe("Zugso Deck aberto com 4 contas")
    expect(say({ kind: "app", lane: "app", who: "1", at: 1 })).toBe("Zugso Deck aberto com 1 conta")
    expect(say({ kind: "app", lane: "app", who: "0", at: 1 })).toBe("Zugso Deck aberto sem nenhuma conta")
  })
})
