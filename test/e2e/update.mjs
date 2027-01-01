// Uma atualização de verdade: instala a 0.0.1, clica em Atualizar e espera a 0.0.2 abrir sozinha. Uso: npm run test:update
// Usa um app à parte, "Zugso Deck Teste", com instalação e dados próprios. No fim, tudo é desinstalado.
import assert from "node:assert/strict"
import { execFile, execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { _electron } from "playwright-core"

const NAME = "Zugso Deck Teste"
const root = path.resolve(import.meta.dirname, "../..")
const temp = mkdtempSync(path.join(os.tmpdir(), "deck-update-"))
const app = path.join(temp, "app")
const exe = path.join(app, `${NAME}.exe`)
const data = path.join(process.env.APPDATA, NAME)
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const started = Date.now()
const say = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${text}`)
const env = { ...process.env }
for (const key of ["ELECTRON_RUN_AS_NODE", "DECK_USER_DATA", "DECK_GAME_URL"]) delete env[key]

async function until(what, check, ms) {
  for (const end = Date.now() + ms; ; await wait(300)) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error(`não aconteceu a tempo: ${what}`)
  }
}
/** A versão do programa instalado, lida do próprio arquivo. */
const installed = () => (existsSync(exe) ? execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Item -LiteralPath '${exe}' -ErrorAction SilentlyContinue).VersionInfo.ProductVersion`], { encoding: "utf8" }).trim() : "")
const running = () => execFileSync("powershell", ["-NoProfile", "-Command", `@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq '${exe}' }).ProcessId -join ','`], { encoding: "utf8" }).trim().split(",").filter(Boolean)
const close = () => running().forEach((pid) => spawnSync("taskkill", ["/PID", pid, "/T", "/F"], { stdio: "ignore" }))

assert.ok(!existsSync(data), `já existe ${data}`)
const files = {}
await Promise.all(["0.0.1", "0.0.2"].map(async (version) => {
  const folder = path.join(temp, version)
  const options = { productName: NAME, appId: "br.zugso.deck.teste", compression: "store", "extraMetadata.version": version, "extraMetadata.productName": NAME, "extraMetadata.name": "zugso-deck-teste", "directories.output": folder }
  await promisify(execFile)(process.execPath, [path.join(root, "node_modules/electron-builder/cli.js"), "--win", "nsis", "--x64", "--publish", "never", ...Object.entries(options).map(([key, value]) => `-c.${key}=${value}`)], { cwd: root, maxBuffer: 1 << 26 })
  files[version] = path.join(folder, `${NAME} Setup ${version}.exe`)
  say(`instalador ${version} pronto`)
}))
const body = readFileSync(files["0.0.2"])
const release = { version: "0.0.2", notes: ["Novidade do teste"], file: "zugso-deck-0.0.2.exe", size: body.length, sha256: createHash("sha256").update(body).digest("hex") }
const server = http.createServer((ask, answer) => (ask.url === "/latest/download/versao.json" ? answer.end(JSON.stringify(release)) : ask.url === `/download/v0.0.2/${release.file}` ? answer.end(body) : answer.writeHead(404).end()))
await new Promise((done) => server.listen(0, "127.0.0.1", done))
env.DECK_UPDATE_URL = `http://127.0.0.1:${server.address().port}`

const open = async () => {
  const deck = await _electron.launch({ executablePath: exe, env })
  const ui = await until("a interface", () => deck.windows().find((one) => one.url().includes("index.html")), 60_000)
  await ui.waitForSelector(".side")
  return { deck, ui }
}
try {
  // O caminho do /D vai sem aspas e por último: é assim que o instalador entende.
  spawnSync(files["0.0.1"], ["/S", `/D=${app}`], { windowsVerbatimArguments: true })
  await until("a 0.0.1 instalada", () => existsSync(exe), 60_000)
  say("0.0.1 instalada")
  const first = await open()
  await first.ui.getByRole("button", { name: "Atualizar para 0.0.2" }).click({ timeout: 30_000 })
  say("cliquei em Atualizar")
  await until("a 0.0.2 abrir sozinha", () => installed().startsWith("0.0.2") && running().length >= 3, 120_000)
  say("a 0.0.2 abriu sozinha")
  close()
  await wait(1500)
  const second = await open()
  const { update } = await second.ui.evaluate(() => window.deck.state())
  assert.equal(update.version, "0.0.2")
  assert.deepEqual(update.updated, { version: "0.0.2", notes: ["Novidade do teste"] })
  await second.ui.evaluate(() => window.deck.update("seen"))
  await second.deck.evaluate(({ app }) => void setTimeout(() => app.quit(), 0))
  say("ok")
} finally {
  server.close()
  server.closeAllConnections()
  close()
  await wait(1500)
  const remove = path.join(app, `Uninstall ${NAME}.exe`)
  if (existsSync(remove)) spawnSync(remove, ["/S", `_?=${app}`], { windowsVerbatimArguments: true })
  for (const folder of [temp, data]) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  say("teste desinstalado")
}
process.exit(0)
