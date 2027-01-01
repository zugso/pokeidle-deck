import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { Updates } from "../../src/main/updates"
import { isNewer, readRelease, type Update } from "../../src/shared/updates"

const installer = Buffer.from("instalador de mentira ".repeat(5000))
const sha256 = createHash("sha256").update(installer).digest("hex")
const release = (more = {}) => ({ version: "0.5.0", notes: ["Novidade um", "Novidade dois"], file: "zugso-deck-0.5.0.exe", size: installer.length, sha256, ...more })

describe("versões", () => {
  it("compara por número, não por letra", () => {
    expect([["0.4.0", "0.3.9"], ["0.10.0", "0.9.0"], ["1.0.0", "0.99.99"]].every(([a, b]) => isNewer(a, b))).toBe(true)
    expect([["0.3.0", "0.3.0"], ["0.3.0", "0.10.0"], ["x", "0.1.0"], ["0.4", "0.3.0"], ["0.4.0-beta", "0.3.0"]].some(([a, b]) => isNewer(a, b))).toBe(false)
  })
  it("só aceita uma publicação completa, com nome de arquivo simples", () => {
    expect(readRelease(release())).toEqual(release())
    for (const bad of [null, [], {}, release({ version: "0.5" }), release({ sha256: "abc" }), release({ size: 0 }), release({ size: 9e9 }), release({ file: "../x.exe" }), release({ file: "x.bat" }), release({ file: "a/b.exe" })]) expect(readRelease(bad)).toBeNull()
    expect(readRelease(release({ notes: ["a", 3, " ", "b".repeat(900)] }))?.notes).toEqual(["a", "b".repeat(300)])
    expect(readRelease(release({ notes: "x" }))?.notes).toEqual([])
  })
})

describe("atualização", () => {
  let server: http.Server | undefined
  afterEach(() => void (server?.closeAllConnections(), server?.close()))

  async function setup({ data = release() as unknown, body = installer as Buffer, version = "0.3.0", install = async (_file: string) => true as boolean } = {}) {
    const box = { data, body, hits: [] as string[], slow: false }
    server = http.createServer((ask, answer) => {
      box.hits.push(ask.url!)
      if (ask.url === "/latest/download/versao.json") return box.data === undefined ? answer.writeHead(404).end() : answer.end(JSON.stringify(box.data))
      if (ask.url !== "/download/v0.5.0/zugso-deck-0.5.0.exe") return answer.writeHead(404).end()
      if (!box.slow) return answer.end(box.body)
      answer.write(box.body.subarray(0, 1000))
    })
    await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done))
    const directory = mkdtempSync(path.join(os.tmpdir(), "deck-teste-"))
    const steps: string[] = []
    const logged: string[] = []
    const make = (version: string) => new Updates({ version, directory, base: `http://127.0.0.1:${(server!.address() as { port: number }).port}`, fetch, install, log: (text: string) => void logged.push(text), emit: (state: Update) => steps.at(-1) !== state.step && steps.push(state.step) })
    return { box, directory, steps, logged, make, updates: make(version) }
  }

  it("acha, baixa, confere e instala", async () => {
    let got: Buffer | undefined
    const { updates, steps, make } = await setup({ install: async (file) => ((got = readFileSync(file)), true) })
    await updates.check()
    expect(updates.state).toMatchObject({ step: "available", version: "0.3.0", next: { version: "0.5.0", notes: ["Novidade um", "Novidade dois"], size: installer.length } })
    await updates.update()
    expect(got?.equals(installer)).toBe(true)
    expect(steps).toEqual(["available", "downloading", "installing"])
    // Na versão nova, o app conta o que mudou uma vez só.
    const after = make("0.5.0")
    expect(after.state.updated).toMatchObject({ version: "0.5.0", notes: ["Novidade um", "Novidade dois"] })
    after.seen()
    expect(after.state.updated).toBeUndefined()
    expect(make("0.5.0").state.updated).toBeUndefined()
  })
  it("nada é baixado sem um clique", async () => {
    const { updates, box } = await setup()
    await updates.check()
    await updates.check()
    expect(box.hits.every((one) => one.endsWith("versao.json"))).toBe(true)
  })
  it("olhar para a janela procura na hora, sem repetir a cada instante", async () => {
    const { updates, box } = await setup()
    const look = async (now: number) => (await updates.look(now), box.hits.length)
    expect(await look(1_000_000)).toBe(1)
    expect(updates.state.step).toBe("available")
    expect(await look(1_010_000)).toBe(1)
    expect(await look(1_031_000)).toBe(2)
  })
  it("um arquivo trocado ou cortado nunca é aberto", async () => {
    for (const body of [Buffer.from("x".repeat(installer.length)), installer.subarray(0, 500)]) {
      let opened = false
      const { updates, directory } = await setup({ body, install: async () => (opened = true) })
      await updates.check()
      await updates.update()
      expect(updates.state.step).toBe("failed")
      expect(opened).toBe(false)
      expect(existsSync(path.join(directory, "baixado"))).toBe(false)
      server!.close()
    }
  })
  it("a mesma versão ou uma mais velha não aparece", async () => {
    for (const version of ["0.5.0", "0.6.0"]) {
      const { updates } = await setup({ version })
      await updates.check()
      expect(updates.state).toMatchObject({ step: "current", next: undefined })
    }
  })
  it("sozinha, uma falha de internet não incomoda; com um clique, ela aparece", async () => {
    const { updates, steps, box } = await setup()
    box.data = undefined
    await updates.check()
    expect(steps).toEqual([])
    await expect(updates.check(true)).rejects.toThrow("Não foi possível procurar atualizações. Confira a internet.")
    expect(updates.state.step).toBe("idle")
  })
  it("o mesmo problema entra uma vez só no registro", async () => {
    const { updates, logged, box } = await setup()
    box.data = undefined
    await updates.check()
    await updates.check()
    expect(logged).toEqual(["atualização: resposta 404"])
    box.data = release()
    await updates.check()
    box.data = undefined
    await updates.check()
    expect(logged).toHaveLength(2)
  })
  it("dá para desistir do download e tentar de novo", async () => {
    const { updates, box } = await setup()
    await updates.check()
    box.slow = true
    const work = updates.update()
    await expect.poll(() => updates.state.step).toBe("downloading")
    updates.cancel()
    await work
    expect(updates.state.step).toBe("available")
    box.slow = false
    await updates.update()
    expect(updates.state.step).toBe("installing")
  })
  it("se a pessoa fica no jogo ou o instalador não abre, a atualização continua disponível", async () => {
    const { updates, make } = await setup({ install: async () => false })
    await updates.check()
    await updates.update()
    expect(updates.state.step).toBe("available")
    expect(make("0.3.0").state.updated).toBeUndefined()
    const broken = await setup({ install: async () => { throw new Error("bloqueado") } })
    await broken.updates.check()
    await broken.updates.update()
    expect(broken.updates.state.step).toBe("failed")
  })
  it("um registro estragado não derruba o app", async () => {
    const { directory, make } = await setup()
    writeFileSync(path.join(directory, "instalando.json"), "{")
    expect(make("0.5.0").state.step).toBe("idle")
  })
})
