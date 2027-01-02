import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { place } from "../../src/main/frame"
import { isLogin, isWeb } from "../../src/main/links"
import { clean, Log } from "../../src/main/log"
import { Notices } from "../../src/main/notices"
import { parseSettings } from "../../src/main/settings"

describe("avisos", () => {
  it("um por conta a cada dez minutos", () => {
    const notices = new Notices()
    expect(notices.allow("a", 0)).toBe(true)
    expect(notices.allow("a", 599_999)).toBe(false)
    expect(notices.allow("b", 1)).toBe(true)
    expect(notices.allow("a", 600_000)).toBe(true)
  })
})

describe("registros", () => {
  it("tira e-mail, parâmetros de endereço e pasta do usuário", () => {
    expect(clean("falha de ana.b+1@mail.com em https://x.com/a/b?token=abc#code=9 C:\\Users\\Ana\\x"))
      .toBe("falha de <email> em https://x.com/a/b C:\\Users\\<usuario>\\x")
  })
  it("apaga o que passou de catorze dias e só mexe nos próprios arquivos", () => {
    const folder = mkdtempSync(path.join(os.tmpdir(), "deck-teste-"))
    const old = (name: string, days: number) => {
      writeFileSync(path.join(folder, name), "x")
      const when = new Date(Date.now() - days * 86_400_000)
      utimesSync(path.join(folder, name), when, when)
    }
    old("deck-2026-12-01.log", 15)
    old("deck-2026-12-20.log", 13)
    old("outro.txt", 90)
    new Log(folder).write("oi")
    const left = readdirSync(folder)
    expect(left).not.toContain("deck-2026-12-01.log")
    expect(left).toEqual(expect.arrayContaining(["deck-2026-12-20.log", "outro.txt"]))
    expect(left).toHaveLength(3)
  })
})

describe("ajustes", () => {
  it("valores de fábrica, ignorando o que não serve", () => {
    const factory = { closeToTray: true, keepAwake: true, startWithWindows: false, noticeFall: true, noticeCall: true, noticeLive: false, syncChannels: true, hideFarmed: false, freezeHidden: true, compact: false }
    expect(parseSettings(undefined)).toEqual(factory)
    expect(parseSettings({ noticeLive: true, keepAwake: "não", outro: 1 })).toEqual({ ...factory, noticeLive: true })
    // Quem tinha desligado os avisos antes continua sem eles.
    expect(parseSettings({ notices: false })).toEqual({ ...factory, noticeFall: false, noticeCall: false })
  })
})

describe("lugar da janela", () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 }
  it("volta onde estava", () => expect(place({ x: 50, y: 60, width: 1200, height: 800, maximized: false }, [screen])).toEqual({ x: 50, y: 60, width: 1200, height: 800 }))
  it("num monitor que sumiu, volta ao centro", () => expect(place({ x: 2500, y: 60, width: 1200, height: 800, maximized: false }, [screen])).toEqual({ width: 1200, height: 800 }))
  it("nunca fica maior que a tela nem menor que o mínimo", () => {
    expect(place({ x: 0, y: 0, width: 9000, height: 9000, maximized: false }, [screen])).toMatchObject({ width: 1920, height: 1040 })
    expect(place({ x: 0, y: 0, width: 10, height: 10, maximized: false }, [screen])).toMatchObject({ width: 960, height: 600 })
  })
})

describe("links", () => {
  it("só abre web no navegador", () => {
    expect(["https://a.com", "http://a.com"].every(isWeb)).toBe(true)
    expect(["file:///c:/x", "javascript:1", "ms-settings:", "x", ""].some(isWeb)).toBe(false)
  })
  it("reconhece as janelas de login e não se engana com nomes parecidos", () => {
    const game = "https://pokeidle.io/"
    expect(["https://accounts.google.com/o/oauth2", "https://discord.com/oauth2/authorize?x=1", "https://pokeidle.io/auth", "about:blank"].every((url) => isLogin(url, game))).toBe(true)
    expect(["https://accounts.google.com.mau.io/", "https://discord.com/invite/abc", "https://discord.gg/abc", "http://accounts.google.com/", "https://mau.io/?u=https://pokeidle.io"].some((url) => isLogin(url, game))).toBe(false)
  })
})
