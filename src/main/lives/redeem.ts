import type { Pack } from "../../shared/types"

/** Onde parou: `open`, a janela de pontos não abriu. `reward`, o bônus não está lá. `confirm`, o botão final não apareceu ou está desligado. `clicked`, o resgate foi pedido. */
export type Redeemed = { step: "open" | "reward" | "confirm" | "clicked"; /** Os botões que estavam à vista, para entender uma mudança do site. */ seen: string[] }

/** Os preços da Twitch, que não tem uma consulta pública deles. O resgate confere na tela antes de clicar. */
export const TWITCH_PACKS: Pack[] = ([["xp", "Bônus +15% XP PokeIdle", 300], ["capture", "Bônus de +15% Capture Boost", 500], ["shiny", "Bônus de +15% Shiny Boost", 1000]] as const).flatMap(([kind, title, cost]) =>
  [1, 3, 5, 10].map((hours) => ({ kind, hours, cost: cost * hours, title: hours === 1 ? title : `${title} (${hours}h)`, on: true })),
)

/**
 * O resgate na própria página, como a pessoa faria: abre os pontos, escolhe o bônus e confirma.
 * Só clica num bônus com o nome exato e o preço esperado, e só num botão de confirmar que esteja ligado.
 */
export const redeem = (open: string, { title, cost }: Pick<Pack, "title" | "cost">) => `(async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const plain = (text) => (text ?? "").replace(/\\s+/g, " ").trim()
  const title = ${JSON.stringify(title)}, cost = ${JSON.stringify(String(cost))}
  const priced = (text) => plain(text).replace(/(\\d)[.,\\s](?=\\d{3}(\\D|$))/g, "$1")
  const all = () => [...document.querySelectorAll("button, [role=button]")]
  // Na Twitch o nome da recompensa às vezes não está no texto do botão, e sim no aria-label, no title ou no alt do ícone.
  const labels = (box) => {
    const out = [box.getAttribute("aria-label"), box.getAttribute("title")]
    for (const img of box.querySelectorAll("img[alt]")) out.push(img.getAttribute("alt"))
    return out.filter(Boolean).map(plain)
  }
  const named = (text) => plain(priced(text).replace(cost, " ")) === title
  // O preço fica no botão, e o nome nele, nos atributos ou logo abaixo. No chat o nome aparece sem um botão com o preço.
  const find = () => {
    for (const button of all()) {
      if (!new RegExp("(^|\\\\D)" + cost + "(\\\\D|$)").test(priced(button.textContent))) continue
      for (let box = button, up = 0; box && up < 4; box = box.parentElement, up++) {
        if (box !== button && box.querySelectorAll("button, [role=button]").length > 1) break
        if (named(box.textContent) || labels(box).some(named)) return button
      }
    }
  }
  const until = async (what, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(250)) {
      const found = what()
      if (found) return found
    }
  }
  const seen = () => all().map((one) => {
    const parts = [plain(one.textContent), ...labels(one)]
    return [...new Set(parts.filter(Boolean))].join(" / ")
  }).filter((text) => /\\d|resgat|desbloque|unlock|redeem|claim/i.test(text)).slice(-12).map((text) => text.slice(0, 80))
  if (!find()) {
    const points = document.querySelector(${JSON.stringify(open)})
    const button = points?.closest("button") ?? points?.querySelector("button") ?? points
    if (!button) return { step: "open", seen: [] }
    button.click()
    // Na primeira vez a Twitch mostra uma apresentação antes da lista.
    await until(() => {
      if (find()) return true
      all().find((one) => /^(comece agora|get started)/i.test(plain(one.textContent)))?.click()
    }, 8000)
  }
  const reward = find()
  if (!reward) return { step: "reward", seen: seen() }
  const before = new Set(all())
  reward.click()
  const confirm = await until(() => all().find((one) => {
    if (before.has(one) || one.disabled || one.getAttribute("aria-disabled") === "true") return false
    const text = plain(priced([one.textContent, one.getAttribute("aria-label"), one.getAttribute("title")].filter(Boolean).join(" ")))
    if (/necess|needed|ating|faltam|insuf/i.test(text)) return false
    return /^(resgatar|desbloquear|unlock|redeem|claim)/i.test(text) || (new RegExp("(^|\\\\D)" + cost + "(\\\\D|$)").test(text) && text.length < 30)
  }), 6000)
  if (!confirm) return { step: "confirm", seen: seen() }
  confirm.click()
  await wait(1500)
  return { step: "clicked", seen: [] }
})()`
