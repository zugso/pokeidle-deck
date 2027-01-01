import type { Pack, Platform } from "../../shared/types"
import { readPacks } from "./bonus"
import type { Answer } from "./look"
import { TWITCH_PACKS } from "./redeem"

/** O que se lê de uma página de live. Nunca inclui chat, sessão ou dados da conta. */
export type Reading = { /** O endereço da página, para saber se ela ainda é a do canal. */ path: string; playing: boolean; time: number; height: number; points: string | null; chest: boolean; signedOut: boolean; human: boolean }

/** O que se sabe de um canal sem login. */
export type About = { live: boolean; title?: string; photo?: string; /** O nome que a pessoa deu à live, e quantos assistem. */ topic?: string; viewers?: number }

export type Site = {
  title: string
  /** O cookie que existe enquanto a pessoa está logada. Só se olha se ele existe. */
  cookie: string
  login: string
  page(channel: string): string
  /** Consulta pública, sem login. */
  about(channel: string, look: (url: string) => Promise<Answer>): Promise<About>
  /** Nome e foto, quando não vêm com o resto. Basta uma vez. */
  profile?(channel: string, look: (url: string) => Promise<Answer>): Promise<Pick<About, "title" | "photo">>
  /** Os bônus do PokeIdle que o canal dá por pontos. */
  packs?(channel: string, look: (url: string) => Promise<Answer>): Promise<Pack[]>
  /** Os bônus de sempre, quando o site não tem essa consulta. Valem só para os streamers do PokeIdle. */
  usual?: Pack[]
  /** O que abre a janela de pontos. */
  rewards: string
  /** O canal de um endereço do site. */
  at(path: string): string
  /** `play`: volta a tocar um vídeo parado. Não vale com a pessoa olhando a página. */
  read(play: boolean): string
  /** Tira um quadro do vídeo. */
  frame: string
  /** Clica no baú. */
  claim?: string
  /** Guarda a menor qualidade, que vale a partir da próxima carga. Devolve \`true\` se já estava guardada. */
  prefer?: string
  /** Escolhe a menor qualidade no menu do player. */
  lower?: string
}

const reading = (at: { video: string; points: string; chest?: string; signedOut?: string }) => (play: boolean) => `(() => {
  const video = document.querySelector(${JSON.stringify(at.video)})
  if (${play} && video && video.paused && video.readyState > 1) video.play().catch(() => {})
  return {
    path: location.pathname,
    playing: !!video && !video.paused,
    time: video ? video.currentTime : 0,
    height: video ? video.videoHeight : 0,
    points: document.querySelector(${JSON.stringify(at.points)})?.textContent.trim() || null,
    chest: ${at.chest ? `!!document.querySelector(${JSON.stringify(at.chest)})` : "false"},
    signedOut: ${at.signedOut ? `!!document.querySelector(${JSON.stringify(at.signedOut)})` : "false"},
    human: /^(just a moment|um momento)/i.test(document.title),
  }
})()`

/** Um quadro pequeno do vídeo que está tocando, para a pessoa ver o que o app assiste. */
export const frame = (video: string) => `(() => {
  const video = document.querySelector(${JSON.stringify(video)})
  if (!video || !video.videoWidth) return null
  const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 180 })
  canvas.getContext("2d").drawImage(video, 0, 0, 320, 180)
  return canvas.toDataURL("image/jpeg", 0.7)
})()`

const CHEST = '[data-test-selector="community-points-summary"] .claimable-bonus__icon'

/** O menu do player, como a pessoa usaria: engrenagem, Qualidade, última opção. */
const LOWER = `(async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const find = async (what) => {
    for (let left = 15; left; left--) {
      const all = document.querySelectorAll('[data-a-target="' + what + '"]')
      if (all.length) return [...all]
      await wait(200)
    }
    return []
  }
  const gear = (await find("player-settings-button"))[0]
  if (!gear) return false
  gear.click()
  const quality = (await find("player-settings-menu-item-quality"))[0]
  if (!quality) return false
  quality.click()
  const last = (await find("player-settings-submenu-quality-option")).at(-1)
  if (!last) return false
  ;(last.matches("input") ? last : last.querySelector("input") ?? last).click()
  await wait(300)
  if (document.querySelector('[data-a-target="player-settings-submenu-quality-option"],[data-a-target="player-settings-menu-item-quality"]')) gear.click()
  return true
})()`

/** \`fake\` é o endereço do servidor dos testes. */
export function sites(fake?: string): Record<Platform, Site> {
  const twitch = fake ? `${fake}twitch/` : "https://www.twitch.tv/"
  const kick = fake ? `${fake}kick/` : "https://kick.com/"
  const at = (base: string) => (path: string) => path.slice(new URL(base).pathname.length).split("/")[0].toLowerCase()
  return {
    twitch: {
      title: "Twitch",
      cookie: "auth-token",
      login: `${twitch}login`,
      page: (channel) => twitch + channel,
      at: at(twitch),
      async about(channel, look) {
        // A miniatura só existe para quem está ao vivo. Fora do ar, o endereço leva a uma imagem padrão.
        const answer = await look(`${fake ? `${twitch}previas/` : "https://static-cdn.jtvnw.net/previews-ttv/live_user_"}${channel}-80x45.jpg?t=${Date.now()}`)
        if (answer.location?.includes("404_preview") || answer.status === 404) return { live: false }
        if (answer.status !== 200) throw new Error(`resposta ${answer.status}`)
        return { live: true }
      },
      async profile(channel, look) {
        const { body } = await look(`${fake ? `${twitch}perfil/` : twitch}${channel}`)
        const tag = (name: string) => new RegExp(`<meta property="og:${name}" content="([^"]+)"`).exec(body)?.[1]
        return { title: tag("title")?.replace(/ - Twitch$/, ""), photo: tag("image") }
      },
      usual: TWITCH_PACKS,
      rewards: '[data-test-selector="copo-balance-string"]',
      read: reading({ video: "video", points: '[data-test-selector="copo-balance-string"]', chest: CHEST, signedOut: '[data-a-target="login-button"]' }),
      frame: frame("video"),
      claim: `document.querySelector(${JSON.stringify(CHEST)})?.closest("button")?.click()`,
      lower: LOWER,
    },
    kick: {
      title: "Kick",
      cookie: "session_token",
      login: kick,
      page: (channel) => kick + channel,
      at: at(kick),
      async about(channel, look) {
        const answer = await look(`${fake ? kick : "https://kick.com/"}api/v2/channels/${channel}`)
        if (answer.status === 404) return { live: false }
        if (answer.status !== 200) throw new Error(`resposta ${answer.status}`)
        const { livestream, user } = JSON.parse(answer.body) as { livestream?: { session_title?: unknown; viewer_count?: unknown } | null; user?: { username?: string; profile_pic?: string } }
        return {
          live: !!livestream,
          title: user?.username,
          photo: user?.profile_pic,
          topic: typeof livestream?.session_title === "string" ? livestream.session_title.slice(0, 140) : undefined,
          viewers: Number.isInteger(livestream?.viewer_count) ? (livestream!.viewer_count as number) : undefined,
        }
      },
      async packs(channel, look) {
        const answer = await look(`${fake ? kick : "https://kick.com/"}api/v2/channels/${channel}/rewards`)
        if (answer.status === 404) return []
        if (answer.status !== 200) throw new Error(`resposta ${answer.status}`)
        return readPacks(JSON.parse(answer.body))
      },
      rewards: '[data-testid="channel-points-button"]',
      read: reading({ video: "#video-player", points: '[data-testid="channel-points-value"]', signedOut: '[data-testid="login"]' }),
      frame: frame("#video-player"),
      prefer: `sessionStorage.getItem("stream_quality") === "160" || (sessionStorage.setItem("stream_quality", "160"), false)`,
    },
  }
}
