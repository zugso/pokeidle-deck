import { existsSync, renameSync } from "node:fs"
import path from "node:path"

/** Até a versão 0.1.0, o app se chamava PokeIdle Deck. */
const OLD = "PokeIdle Deck"
const NEW = "Zugso Deck"

/** A pasta de dados. Na primeira vez com o nome novo, leva junto as contas e os logins. */
export function dataFolder(roaming: string, name = NEW, move: (from: string, to: string) => void = renameSync): string {
  const [from, to] = [OLD, name].map((one) => path.join(roaming, one))
  if (name !== NEW) return to
  const used = (folder: string) => existsSync(path.join(folder, "contas.json"))
  if (used(to) || !used(from)) return to
  try {
    // O Windows ou o próprio Electron pode ter criado a pasta nova antes, sem nenhuma conta dentro.
    if (existsSync(to)) move(to, `${to} (sem contas ${Date.now()})`)
    move(from, to)
    return to
  } catch {
    // Alguém ainda usa a pasta. Melhor continuar nela do que parecer que as contas sumiram.
    return from
  }
}
