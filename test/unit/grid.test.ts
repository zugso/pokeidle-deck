import { describe, expect, it } from "vitest"
import { grid, page } from "../../src/shared/grid"
import type { Layout, Rect } from "../../src/shared/types"

const area = { x: 220, y: 48, width: 1000, height: 700 }
const apart = (a: Rect, b: Rect) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

describe("grade", () => {
  it("uma conta ocupa tudo", () => expect(grid(1, area)).toEqual([area]))
  it("duas dividem em colunas iguais", () => {
    expect(grid(2, area)).toEqual([{ x: 220, y: 48, width: 496, height: 700 }, { x: 724, y: 48, width: 496, height: 700 }])
  })
  it("quatro ficam em duas linhas", () => {
    const cells = grid(4, area)
    expect(cells.map((cell) => [cell.x, cell.y])).toEqual([[220, 48], [724, 48], [220, 402], [724, 402]])
  })
  it("nada se sobrepõe, sai da área ou fica quebrado", () => {
    for (const layout of [1, 2, 4] as Layout[]) for (const size of [[1000, 700], [1001, 701], [333, 257]]) {
      const space = { x: 64, y: 48, width: size[0], height: size[1] }
      const cells = grid(layout, space)
      expect(cells).toHaveLength(layout)
      cells.forEach((cell, i) => {
        expect(Object.values(cell).every((value) => Number.isInteger(value) && value >= 0)).toBe(true)
        expect(cell.x + cell.width).toBeLessThanOrEqual(space.x + space.width)
        expect(cell.y + cell.height).toBeLessThanOrEqual(space.y + space.height)
        cells.slice(i + 1).forEach((other) => expect(apart(cell, other)).toBe(true))
      })
    }
  })
  it("numa área minúscula não gera tamanho negativo", () => {
    for (const layout of [1, 2, 4] as Layout[]) for (const cell of grid(layout, { x: 0, y: 0, width: 5, height: 5 })) {
      for (const one of [cell, page(cell)]) expect(Math.min(one.width, one.height)).toBeGreaterThanOrEqual(0)
    }
  })
  it("a página fica abaixo do cabeçalho, dentro da moldura", () => {
    expect(page({ x: 10, y: 20, width: 300, height: 200 })).toEqual({ x: 11, y: 54, width: 298, height: 165 })
  })
})
