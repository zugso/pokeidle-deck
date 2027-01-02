import { type BrowserWindow, type Session, session, shell, type WebContents } from "electron"
import { isLogin, isWeb, sameSite } from "./links"

const FREE = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write"])
const PAGE = { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false, /** Uma conta que carrega não pode puxar o teclado de quem digita em outra. */ focusOnNavigation: false }
const ready = new WeakSet<Session>()

/** O nome que o jogo dá à tabela de preços quando a pessoa a exporta. */
const SHEET = /tabela-de-precos-pokemon.*\.csv$/i

/** A sessão de uma conta: login e cookies só dela, e quase nenhuma permissão. */
export function accountSession(id: string, game: string, ask: () => Promise<boolean>, sheet: (file: string) => void): Session {
  const own = session.fromPartition(`persist:conta-${id}`)
  if (ready.has(own)) return own
  ready.add(own)
  let camera = false
  own.setPermissionCheckHandler((_page, permission, origin) => FREE.has(permission) || (permission === "media" && camera && sameSite(origin, game)))
  own.setPermissionRequestHandler((_page, permission, answer, details) => {
    if (FREE.has(permission)) return answer(true)
    const media = permission === "media" ? ((details as { mediaTypes?: string[] }).mediaTypes ?? []) : []
    // O jogo pode pedir a câmera para a verificação de identidade. Só a pessoa decide, a cada vez que o app abre.
    if (!media.length || media.some((type) => type !== "video") || !sameSite(details.requestingUrl, game)) return answer(false)
    if (camera) return answer(true)
    void ask().then((yes) => answer((camera = yes)))
  })
  // Exportada por aqui, a planilha entra sozinha em Preços. Os outros downloads seguem como em qualquer navegador.
  own.on("will-download", (_event, item) => {
    if (SHEET.test(item.getFilename())) item.once("done", (_done, how) => how === "completed" && sheet(item.getSavePath()))
  })
  return own
}

export const pageOptions = (own: Session) => ({ ...PAGE, session: own })

/** Login abre numa janela do app, na mesma sessão. Outros links vão para o navegador da pessoa. */
export function guardPage(page: WebContents, game: string, owner: () => BrowserWindow | undefined, born: (child: BrowserWindow) => void) {
  page.setWindowOpenHandler(({ url }) => {
    if (!isLogin(url, game)) {
      if (isWeb(url)) void shell.openExternal(url)
      return { action: "deny" }
    }
    return { action: "allow", overrideBrowserWindowOptions: { parent: owner(), width: 520, height: 720, autoHideMenuBar: true, backgroundColor: "#191919", webPreferences: PAGE } }
  })
  const stay = (event: { preventDefault(): void; url: string }) => {
    if (!isWeb(event.url) && event.url !== "about:blank") event.preventDefault()
  }
  page.on("will-navigate", stay)
  page.on("will-redirect", stay)
  page.on("did-create-window", (child) => {
    // Os atalhos do app não valem numa janela de login.
    child.removeMenu()
    born(child)
    guardPage(child.webContents, game, owner, born)
  })
}
