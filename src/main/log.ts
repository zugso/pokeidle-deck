import { appendFileSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs"
import path from "node:path"

const KEEP = 14 * 86_400_000
const OURS = /^deck-\d{4}-\d{2}-\d{2}\.log$/

/** Tira do texto o que identifica a pessoa. */
export const clean = (text: string) =>
  text
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<email>")
    .replace(/([A-Za-z]:\\Users\\)[^\\\s]+/g, "$1<usuario>")

/** Registros do app, só neste computador. Um problema aqui nunca pode derrubar o app. */
export class Log {
  constructor(readonly folder: string) {
    try {
      mkdirSync(folder, { recursive: true })
      for (const name of readdirSync(folder)) {
        const file = path.join(folder, name)
        if (OURS.test(name) && Date.now() - statSync(file).mtimeMs > KEEP) rmSync(file)
      }
    } catch {}
  }

  write(text: string) {
    const now = new Date().toISOString()
    try {
      appendFileSync(path.join(this.folder, `deck-${now.slice(0, 10)}.log`), `${now} ${clean(text)}\n`)
    } catch {}
  }
}
