import type { AccountView, Channel } from "../../shared/types"

export const describe = (one: AccountView) =>
  one.status === "error" ? "Com problema" : one.status === "closed" ? "Fechada" : one.status === "loading" ? "Abrindo" : one.frozen ? "Congelada" : one.still ? "Fora da tela" : "Rodando"

export const megabytes = (value: number | undefined) => (value ? `${value.toLocaleString("pt-BR")} MB` : "")

/** "agora", "há 3 min". */
export function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000)
  return minutes < 1 ? "agora" : minutes < 60 ? `há ${minutes} min` : `há ${Math.floor(minutes / 60)} h`
}

export const percent = (value: number) => (value < 1 ? "menos de 1%" : `${Math.round(value)}%`)

/** O menu abre logo abaixo do botão, ou no ponto do clique direito. */
export const below = (element: Element): [number, number] => {
  const { left, bottom } = element.getBoundingClientRect()
  return [left, bottom + 4]
}

const whole = (value: number) => Math.round(value).toLocaleString("pt-BR")
export const points = (value: number | null) => (value === null ? "" : whole(value))

/** "45 min", "3 h 05 min". */
export function duration(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60_000)
  if (minutes >= 60 && minutes % 60 === 0) return `${whole(minutes / 60)} h`
  return minutes < 60 ? `${minutes} min` : `${whole(Math.floor(minutes / 60))} h ${String(minutes % 60).padStart(2, "0")} min`
}

/** "menos de 1 min", "6 min": para dizer há quanto tempo. */
export const lapse = (milliseconds: number) => (milliseconds < 60_000 ? "menos de 1 min" : duration(milliseconds))

export const TITLES = { twitch: "Twitch", kick: "Kick" }

export function describeChannel(one: Channel, farm: { paused: boolean; signed: boolean; most: number; problem: string | null }): string {
  if (one.watching) return "Assistindo"
  if (one.live === null) return one.error ? "Sem resposta do site" : "Verificando"
  if (!one.live) return "Fora do ar"
  if (one.resting) return "Ao vivo, tenta de novo em alguns minutos"
  if (farm.paused || !farm.most) return "Ao vivo, farm desligado"
  if (!farm.signed) return "Ao vivo, falta entrar na conta"
  if (farm.problem) return "Ao vivo, esperando você"
  return one.error ? "Ao vivo, tentando abrir" : "Ao vivo, na fila"
}
