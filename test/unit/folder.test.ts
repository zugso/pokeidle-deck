import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { dataFolder } from "../../src/main/folder"

const roaming = () => mkdtempSync(path.join(os.tmpdir(), "deck-teste-"))
const old = (at: string) => {
  mkdirSync(path.join(at, "PokeIdle Deck", "Partitions"), { recursive: true })
  writeFileSync(path.join(at, "PokeIdle Deck", "contas.json"), "antigas")
}

describe("pasta de dados", () => {
  it("leva as contas e os logins do nome antigo", () => {
    const at = roaming()
    old(at)
    expect(dataFolder(at)).toBe(path.join(at, "Zugso Deck"))
    expect(readFileSync(path.join(at, "Zugso Deck", "contas.json"), "utf8")).toBe("antigas")
    expect(existsSync(path.join(at, "Zugso Deck", "Partitions"))).toBe(true)
    expect(existsSync(path.join(at, "PokeIdle Deck"))).toBe(false)
  })
  it("nunca mexe numa pasta nova que já existe", () => {
    const at = roaming()
    old(at)
    mkdirSync(path.join(at, "Zugso Deck"))
    writeFileSync(path.join(at, "Zugso Deck", "contas.json"), "novas")
    expect(dataFolder(at)).toBe(path.join(at, "Zugso Deck"))
    expect(readFileSync(path.join(at, "Zugso Deck", "contas.json"), "utf8")).toBe("novas")
    expect(existsSync(path.join(at, "PokeIdle Deck"))).toBe(true)
  })
  it("uma pasta nova sem contas não impede a mudança", () => {
    const at = roaming()
    old(at)
    mkdirSync(path.join(at, "Zugso Deck", "Cache"), { recursive: true })
    expect(dataFolder(at)).toBe(path.join(at, "Zugso Deck"))
    expect(readFileSync(path.join(at, "Zugso Deck", "contas.json"), "utf8")).toBe("antigas")
  })
  it("um instalador de teste nunca toca nos dados de verdade", () => {
    const at = roaming()
    old(at)
    expect(dataFolder(at, "Zugso Deck Teste")).toBe(path.join(at, "Zugso Deck Teste"))
    expect(existsSync(path.join(at, "PokeIdle Deck"))).toBe(true)
  })
  it("sem nada antigo, usa a nova", () => {
    const at = roaming()
    expect(dataFolder(at)).toBe(path.join(at, "Zugso Deck"))
  })
  it("se não der para mover, continua na antiga em vez de começar vazio", () => {
    const at = roaming()
    old(at)
    expect(dataFolder(at, undefined, () => { throw new Error("em uso") })).toBe(path.join(at, "PokeIdle Deck"))
  })
})
