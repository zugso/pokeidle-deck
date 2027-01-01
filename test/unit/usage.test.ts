import { describe, expect, it } from "vitest"
import { measure, Processor } from "../../src/main/usage"

const one = (pid: number, working: number, own?: number) => ({ pid, memory: { workingSetSize: working * 1024, peakWorkingSetSize: 0, privateBytes: own === undefined ? undefined : own * 1024 } })

describe("memória", () => {
  it("soma os processos de cada conta e conta o resto só no total", () => {
    const metrics = [one(1, 200, 150), one(2, 100, 80), one(3, 90, 300), one(9, 120, 60)]
    expect(measure(metrics, new Map([["a", [1, 2]], ["b", [3]]]))).toEqual({ accounts: { a: 230, b: 90 }, lives: {}, total: 380 })
    expect(measure(metrics, new Map([["a", [1]]]), new Map([["twitch:x", [3]]]))).toEqual({ accounts: { a: 150 }, lives: { "twitch:x": 90 }, total: 380 })
  })
  it("um processo repetido conta uma vez, e um que já fechou não conta", () => {
    expect(measure([one(1, 200, 150)], new Map([["a", [1, 1, 77]], ["b", [77]]]))).toEqual({ accounts: { a: 150, b: 0 }, lives: {}, total: 150 })
  })
  it("sem a medida própria, usa a memória ocupada", () => expect(measure([one(1, 200)], new Map([["a", [1]]]))).toEqual({ accounts: { a: 200 }, lives: {}, total: 200 }))
})

describe("processador", () => {
  const at = (pid: number, seconds: number) => ({ ...one(pid, 1), cpu: { cumulativeCPUUsage: seconds } })
  it("compara com a medida anterior e divide pelos núcleos", () => {
    const cpu = new Processor(4)
    expect(cpu.measure([at(1, 100), at(2, 5)], 1000)).toBeNull()
    expect(cpu.measure([at(1, 101), at(2, 6)], 3000)).toBe(25)
    // Um processo novo não conta o que gastou antes de aparecer, e um que sumiu não desconta.
    expect(cpu.measure([at(1, 101), at(3, 50)], 5000)).toBe(0)
  })
})
