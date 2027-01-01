import type { Layout, Rect } from "./types"

export const TOP = 48
export const EDGE = 8
export const HEAD = 34
export const SIDE = { wide: 240, compact: 64 }

/** O espaço das contas, à direita da lateral e abaixo do topo. */
export function stage(width: number, height: number, compact: boolean): Rect {
  const x = compact ? SIDE.compact : SIDE.wide
  return { x, y: TOP, width: Math.max(0, width - x - EDGE), height: Math.max(0, height - TOP - EDGE) }
}

/** As molduras, da esquerda para a direita e de cima para baixo. */
export function grid(layout: Layout, area: Rect): Rect[] {
  const columns = layout === 1 ? 1 : 2
  const rows = layout === 4 ? 2 : 1
  const width = Math.max(0, Math.floor((area.width - EDGE * (columns - 1)) / columns))
  const height = Math.max(0, Math.floor((area.height - EDGE * (rows - 1)) / rows))
  return Array.from({ length: layout }, (_, i) => ({ x: area.x + (i % columns) * (width + EDGE), y: area.y + Math.floor(i / columns) * (height + EDGE), width, height }))
}

/** A página dentro da moldura: abaixo do cabeçalho e sem cobrir a linha da borda. */
export const page = (cell: Rect): Rect => ({ x: cell.x + 1, y: cell.y + HEAD, width: Math.max(0, cell.width - 2), height: Math.max(0, cell.height - HEAD - 1) })
