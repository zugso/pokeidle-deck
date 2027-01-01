const parse = (url: string) => {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

export const isWeb = (url: string) => ["https:", "http:"].includes(parse(url)?.protocol ?? "")
export const sameSite = (url: string, other: string) => isWeb(url) && parse(url)?.origin === parse(other)?.origin

/** Janelas que precisam abrir dentro do app, para o login valer para aquela conta. O resto vai para o navegador. */
export function isLogin(url: string, game: string): boolean {
  if (url === "about:blank" || sameSite(url, game)) return true
  const at = parse(url)
  if (at?.protocol !== "https:") return false
  return at.hostname === "accounts.google.com" || (at.hostname === "discord.com" && /^\/(api\/)?(v\d+\/)?(oauth2|login)(\/|$)/.test(at.pathname))
}
