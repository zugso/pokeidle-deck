import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { readSafe, writeSafe } from "../../src/main/store"

const file = () => path.join(mkdtempSync(path.join(os.tmpdir(), "deck-teste-")), "contas.json")

describe("gravação segura", () => {
  it("lê o que gravou e não deixa sobras", () => {
    const at = file()
    writeSafe(at, { a: 1 })
    writeSafe(at, { a: 2 })
    expect(readSafe(at)).toEqual({ a: 2 })
    expect(existsSync(`${at}.tmp`)).toBe(false)
  })
  it("arquivo cortado ao meio volta pela cópia", () => {
    const at = file()
    writeSafe(at, { contas: ["um", "dois"] })
    writeFileSync(at, readFileSync(at, "utf8").slice(0, 8))
    expect(readSafe(at)).toEqual({ contas: ["um", "dois"] })
  })
  it("sem arquivo nenhum devolve undefined", () => expect(readSafe(file())).toBeUndefined())
})
