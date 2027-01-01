/** O que cada publicação diz de si mesma, no arquivo `versao.json`. */
export type Release = { version: string; notes: string[]; file: string; size: number; sha256: string }
export type Update = {
  /** A versão instalada. */
  version: string
  step: "idle" | "checking" | "current" | "available" | "downloading" | "installing" | "failed"
  next?: Pick<Release, "version" | "notes" | "size">
  /** De 0 a 100. */
  progress?: number
  /** O app acabou de ser atualizado, e a pessoa ainda não viu o que mudou. */
  updated?: Pick<Release, "version" | "notes">
}

const NUMBER = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/
const LARGEST = 1024 ** 3

export function isNewer(one: string, other: string): boolean {
  const [a, b] = [NUMBER.exec(one), NUMBER.exec(other)]
  if (!a || !b) return false
  for (let i = 1; i < 4; i++) if (Number(a[i]) !== Number(b[i])) return Number(a[i]) > Number(b[i])
  return false
}

/** Uma publicação incompleta ou estranha vale como nenhuma. */
export function readRelease(value: unknown): Release | null {
  const { version, notes, file, size, sha256 } = (value ?? {}) as Record<string, unknown>
  if (typeof version !== "string" || !NUMBER.test(version)) return null
  if (typeof file !== "string" || !/^[\w.-]{1,80}\.exe$/.test(file)) return null
  if (!Number.isInteger(size) || (size as number) <= 0 || (size as number) > LARGEST) return null
  if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) return null
  const lines = (Array.isArray(notes) ? notes : []).filter((one): one is string => typeof one === "string" && !!one.trim()).slice(0, 20)
  return { version, file, size: size as number, sha256, notes: lines.map((one) => one.trim().slice(0, 300)) }
}
