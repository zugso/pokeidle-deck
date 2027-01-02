import { readFileSync, renameSync, writeFileSync } from "node:fs"

/** O Windows recusa por um instante um arquivo que o antivírus ou um backup está lendo. */
const BUSY = /^(EPERM|EACCES|EBUSY|UNKNOWN)$/

function insist(action: () => void) {
  for (let left = 20; ; left--) {
    try {
      return action()
    } catch (error) {
      if (left <= 0 || !BUSY.test((error as NodeJS.ErrnoException).code ?? "")) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
}

function read(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return undefined
  }
}

/** Lê um JSON do app. Se ele estragou, usa a cópia de reserva. */
export const readSafe = (file: string): unknown => read(file) ?? read(`${file}.copia`)

/** Grava ao lado, espera chegar ao disco e só então troca: uma queda nunca deixa o arquivo pela metade. */
function swap(file: string, text: string) {
  insist(() => writeFileSync(`${file}.tmp`, text, { flush: true }))
  insist(() => renameSync(`${file}.tmp`, file))
}

/** Uma de cada vez: a qualquer instante, o arquivo ou a cópia está inteiro. */
export function writeSafe(file: string, data: unknown, spaces = 2) {
  const text = JSON.stringify(data, null, spaces)
  swap(file, text)
  swap(`${file}.copia`, text)
}
