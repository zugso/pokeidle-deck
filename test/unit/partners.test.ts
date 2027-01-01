// @vitest-environment node
import { describe, expect, it } from "vitest"
import { readPartners } from "../../src/main/lives/partners"

describe("streamers do PokeIdle", () => {
  it("lê o canal do link, o nome, quem está ao vivo e quem já dá bônus", () => {
    expect(readPartners({ twitch: [{ link: "https://www.twitch.tv/Ana_TV", title: " Ana TV ", live: true, on: true }], kick: [{ link: "https://kick.com/bia", title: "", live: false, on: false }] })).toEqual({
      twitch: [{ name: "ana_tv", title: "Ana TV", live: true, on: true }],
      kick: [{ name: "bia", title: "bia", live: false, on: false }],
    })
  })
  it("com as janelas fechadas não há lista, e isso não apaga nada", () => {
    expect(readPartners({ twitch: [], kick: [] })).toBeNull()
    expect(readPartners(undefined)).toBeNull()
    expect(readPartners("x")).toBeNull()
  })
  it("recusa o que não é um canal do site certo, e não repete", () => {
    const row = (link: unknown) => ({ link, title: "x", live: true, on: true })
    expect(readPartners({ twitch: [row("https://kick.com/ana"), row("javascript:alert(1)"), row(null), row("https://www.twitch.tv/directory")], kick: [row("https://kick.com/bia"), row("https://kick.com/Bia")] })).toEqual({ kick: [{ name: "bia", title: "x", live: true, on: true }] })
  })
})
