import type { Rect } from "../shared/types"

export type Frame = Rect & { maximized: boolean }
export const SMALLEST = { width: 960, height: 600 }
const FIRST = { width: 1360, height: 860 }

export function parseFrame(value: unknown): Frame | undefined {
  const at = (value ?? {}) as Frame
  if (![at.x, at.y, at.width, at.height].every((one) => Number.isInteger(one) && Math.abs(one) < 100_000)) return undefined
  return { x: at.x, y: at.y, width: at.width, height: at.height, maximized: at.maximized === true }
}

/** Onde abrir a janela. Se o monitor de antes não está mais ligado, ela volta ao centro. */
export function place(frame: Frame | undefined, screens: Rect[]): { x?: number; y?: number; width: number; height: number } {
  const shared = (screen: Rect) => {
    if (!frame) return 0
    const width = Math.min(frame.x + frame.width, screen.x + screen.width) - Math.max(frame.x, screen.x)
    const height = Math.min(frame.y + frame.height, screen.y + screen.height) - Math.max(frame.y, screen.y)
    return width > 0 && height > 0 ? width * height : 0
  }
  const best = screens.reduce((one, other) => (shared(other) > shared(one) ? other : one))
  const want = frame ?? FIRST
  const size = { width: Math.max(SMALLEST.width, Math.min(want.width, best.width)), height: Math.max(SMALLEST.height, Math.min(want.height, best.height)) }
  // A barra do topo precisa ficar ao alcance do mouse.
  return frame && shared(best) ? { ...size, x: frame.x, y: Math.max(frame.y, best.y) } : size
}
