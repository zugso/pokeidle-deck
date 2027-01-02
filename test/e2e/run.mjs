// Abre o app de verdade contra um jogo de mentira. Uso: node test/e2e/run.mjs [cenário...]
// Sem nome, roda todos, cada um no seu processo e com os seus próprios dados.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import http from "node:http"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { _electron } from "playwright-core"
import { fakeGame } from "./game.mjs"

const root = path.resolve(import.meta.dirname, "../..")
const exe = process.env.DECK_EXE
const electron = path.join(root, "node_modules/electron/dist/electron.exe")
// Nenhum teste procura atualização de verdade.
process.env.DECK_UPDATE_URL ??= "http://127.0.0.1:59999"
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const shots = process.env.DECK_SHOTS
/** A ficha da página de Charizard shiny, como o jogo mostra. */
const FICHA_CHARIZARD = [
  "✨ Shiny Charizard +12",
  "Nv 1.234",
  "FIRE",
  "FLYING",
  "FIRE",
  "Shiny",
  "Potência",
  "P3",
  "Qualidade",
  "1,8",
  "HP", "4.500", "IV 19",
  "ATK", "5.100", "IV 19",
  "DEF", "3.900", "IV 30",
  "SP.ATK", "6.200", "IV 25",
  "SP.DEF", "4.000", "IV 16",
  "SPD", "5.300", "IV 32",
  "Stats-base da espécie",
].join("\n")
/** Vendas de mentira do Mercado: Pikachu em ouro e em gemas, para a tela Precificar ter o que mostrar. */
function mercadoDeMentira(game) {
  const minuto = Math.floor(Date.now() / 60_000)
  const pikachu = [
    ...Array.from({ length: 9 }, (_, i) => [60, 5.4, 3, 96, 1.2, 900 + i * 120, i % 3 === 0 ? "g" : "o", minuto - i * 40]),
    ...Array.from({ length: 6 }, (_, i) => [60, 5.09, 3, 90, 1.15, 500 + i * 90, "o", minuto - 500 - i * 60]),
  ]
  const bulbasaur = Array.from({ length: 8 }, (_, i) => [60, 4.5, 2, 84, 1.1, 2000 + i * 100, i % 4 === 0 ? "g" : "o", minuto - i])
  game.mercado.indice = { ate: Date.now() - 3_600_000, dias: 30, limite: 3000, especies: { pikachu: "Pikachu", bulbasaur: "Bulbasaur" } }
  game.mercado.arquivos = { pikachu, bulbasaur }
}

async function until(what, check, ms = 12_000) {
  const end = Date.now() + ms
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error(`não aconteceu a tempo: ${what}`)
    await wait(60)
  }
}

async function launch(game, data = mkdtempSync(path.join(os.tmpdir(), "deck-e2e-")), extra = []) {
  const env = { ...process.env, DECK_GAME_URL: game.url, DECK_USER_DATA: data, DECK_MERCADO_URL: game.url }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({ executablePath: exe ?? electron, args: [...(exe ? [] : [root]), ...extra, "--disable-features=CalculateNativeWinOcclusion"], env })
  const ui = await until("a interface abrir", () => app.windows().find((one) => /index\.html#?$/.test(one.url())))
  await ui.waitForSelector(".side")
  // Uma janela minimizada não desenha nem mede: se isso acontecer fora do roteiro, a falha conta.
  await app.evaluate(({ BrowserWindow, screen }, aside) => {
    const at = BrowserWindow.getAllWindows()[0]
    // Fora dos monitores e da barra de tarefas, para não atrapalhar quem usa o computador. O cenário da janela confere a posição de verdade.
    if (!aside) return
    at.setSkipTaskbar(true)
    at.setPosition(Math.max(...screen.getAllDisplays().map(({ bounds }) => bounds.x + bounds.width)) + 100, 50)
    for (const event of ["minimize", "restore", "hide", "show"]) at.on(event, () => console.log(`[janela] ${new Date().toISOString().slice(14, 23)} ${event}`))
  }, process.argv[2] !== "janela")
  app.process().stdout.on("data", (part) => String(part).includes("[janela]") && process.stdout.write(part))
  const errors = []
  ui.on("pageerror", (error) => errors.push(error.message))
  /** A camada dos menus e das perguntas, por cima de tudo. */
  const layer = () => until("a camada", () => app.windows().find((one) => one.url().endsWith("#camada")))
  const state = () => ui.evaluate(() => window.deck.state())
  return {
    app, ui, data, errors, state, layer,
    /** Responde à pergunta que estiver na tela. */
    reply: async (button) => {
      const choice = (await layer()).getByRole("alertdialog").getByRole("button", { name: button, exact: true })
      await choice.waitFor()
      // Cliques no primeiro instante não valem: podem ser o resto de um clique duplo.
      await wait(450)
      await choice.click()
    },
    add: async (name) => {
      const before = (await state()).accounts.length
      await ui.getByRole("button", { name: "Adicionar conta" }).first().click()
      const { id } = (await until("a conta nova", async () => (await state()).accounts[before]))
      await ui.evaluate(([id, name]) => window.deck.rename(id, name), [id, name])
      return until(`${name} abrir`, async () => (await state()).accounts.find((one) => one.name === name && one.status === "open"))
    },
    pick: async (name, label) => {
      const button = ui.getByRole("button", { name: `Opções de ${name}`, exact: true })
      await button.click()
      // O menu abre encostado no botão.
      const menu = (await layer()).getByRole("menu")
      await until("o menu junto do botão", async () => {
        const [a, b] = [await button.boundingBox().catch(() => null), await menu.boundingBox().catch(() => null)]
        return a && b && Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height)) <= 40
      }, 5000)
      await (await layer()).getByRole("menuitem", { name: label, exact: true }).click()
    },
    /** Abre a tela Farm e devolve o lado de um dos sites. */
    farm: async (site) => {
      await ui.locator(".side").getByRole("button", { name: /^Farm (\d|Desligado|Precisa)/ }).click()
      return ui.getByRole("region", { name: site, exact: true })
    },
    /** Abre um assunto recolhido da tela Farm. */
    fold: async (site, title) => {
      const button = site.locator(".fold").filter({ hasText: title })
      if ((await button.getAttribute("aria-expanded")) === "false") await button.click()
    },
    /** Escolhe um item de uma lista aberta pelo botão. */
    choose: async (button, label) => {
      await button.click()
      await (await layer()).getByRole("menuitemradio", { name: label, exact: true }).click()
    },
    ask: (name, ...args) => ui.evaluate(([name, args]) => window.deck[name](...args), [name, args]),
    views: () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter((one) => one.webContents && /^http:..127.0.0.1:\d+.$/.test(one.webContents.getURL())).map((one) => ({ ...one.getBounds(), visible: one.getVisible() }))),
    quit: async () => { const closed = app.waitForEvent("close"); await app.evaluate(({ app }) => void setTimeout(() => app.quit(), 0)); await closed },
  }
}

const tests = {
  async contas() {
    const game = await fakeGame()
    let deck = await launch(game)
    assert.match(await until("as boas-vindas", () => deck.ui.evaluate(() => document.querySelector("main")?.textContent)), /Suas contas do PokeIdle/)
    await deck.add("Ana")
    await deck.add("Bia")
    await until("dois jogadores", () => game.players.size === 2)
    await deck.add("Caio")
    await deck.add("Duda")
    assert.equal(await deck.ui.getByRole("button", { name: "Adicionar conta" }).count(), 0)
    assert.equal(await deck.ask("add", "Eva"), "O PokeIdle permite até 4 contas por pessoa.")
    await until("quatro jogadores", () => game.players.size === 4)
    const players = [...game.players.keys()].sort()

    // Uma segunda abertura só mostra a janela que já existe.
    const env = { ...process.env, DECK_GAME_URL: game.url, DECK_USER_DATA: deck.data }
    delete env.ELECTRON_RUN_AS_NODE
    const second = spawn(exe ?? electron, exe ? [] : [root], { env, stdio: "ignore" })
    const code = await Promise.race([new Promise((done) => second.once("exit", done)), wait(8000).then(() => "ainda aberta")])
    assert.equal(code, 0)

    await deck.pick("Bia", "Renomear")
    await deck.ui.getByLabel("Nome da conta").fill("Bia farm")
    await deck.ui.keyboard.press("Enter")
    await deck.pick("Duda", "Mover para cima")
    await wait(300)
    await deck.quit()
    game.players.clear()
    deck = await launch(game, deck.data)
    await until("os quatro logins voltarem", () => game.players.size === 4)
    assert.deepEqual([...game.players.keys()].sort(), players)
    assert.deepEqual((await deck.state()).accounts.map((one) => one.name), ["Ana", "Bia farm", "Duda", "Caio"])

    // Fechar guarda o login. Remover apaga.
    await deck.pick("Ana", "Fechar")
    await until("fechar", async () => (await deck.state()).accounts[0].status === "closed")
    await deck.pick("Ana", "Abrir")
    await until("reabrir", async () => (await deck.state()).accounts[0].status === "open")
    await wait(600)
    assert.equal(game.players.size, 4)
    await deck.pick("Ana", "Remover")
    await deck.reply("Remover")
    await until("remover", async () => (await deck.state()).accounts.length === 3)
    assert.deepEqual(deck.errors, [])
    await deck.quit()

    // Um arquivo cortado por uma queda volta pela cópia.
    const file = path.join(deck.data, "contas.json")
    writeFileSync(file, readFileSync(file, "utf8").slice(0, 40))
    deck = await launch(game, deck.data)
    assert.equal((await deck.state()).accounts.length, 3)
    await deck.quit()
    await game.stop()
  },

  async precos() {
    const game = await fakeGame()
    const { mercado } = game
    const ate = Date.now() - 60_000
    const minuto = Math.floor(ate / 60_000)
    // As vendas do Mercado: da mais nova para a mais velha, como no arquivo do site.
    const pikachu = [
      ...Array.from({ length: 7 }, (_, i) => [60, 5, 3, 90, 1.2, 1000 + i * 100, "o", minuto - i]),
      ...Array.from({ length: 5 }, (_, i) => [60, 5, 3, 90, 1.2, 500 + i * 100, "g", minuto - 7 - i]),
    ]
    const bulbasaur = Array.from({ length: 8 }, (_, i) => [60, 4.5, 2, 84, 1.1, 2000 + i * 100, i % 4 === 0 ? "g" : "o", minuto - i])
    mercado.indice = { ate, dias: 30, limite: 3000, especies: { pikachu: "Pikachu", bulbasaur: "Bulbasaur", squirtle: "Squirtle" } }
    mercado.arquivos = { pikachu, bulbasaur, squirtle: [] }

    const deck = await launch(game)
    const { ui } = deck
    await ui.locator(".side").getByRole("button", { name: "Precificar", exact: true }).click()
    await ui.getByRole("heading", { name: "Precificar", exact: true }).waitFor()

    // Shiny: colar a ficha preenche os campos e a conta sai pela tabela da staff, linha por linha.
    await ui.getByLabel("Ficha do jogo", { exact: true }).fill(FICHA_CHARIZARD)
    await ui.getByText(/^Lido: Charizard ✨/).waitFor()
    assert.equal(await ui.getByLabel("Espécie", { exact: true }).inputValue(), "Charizard")
    assert.equal(await ui.getByLabel("Nível", { exact: true }).inputValue(), "1234")
    assert.equal(await ui.getByLabel("Qualidade", { exact: true }).inputValue(), "1,8")
    assert.equal(await ui.getByLabel("IV de HP", { exact: true }).inputValue(), "19")
    await ui.locator(".prec-total b").waitFor()
    assert.equal(await ui.locator(".prec-total b").textContent(), "46,7k")
    assert.equal(await ui.locator(".prec-modo").textContent(), "Nota agora 7,773 · na evolução final 8,044, como Mega Charizard X.")
    assert.equal(await ui.locator(".prec-tabela tbody tr").count(), 7)
    await ui.getByText("De onde veio a nota na evolução final").click()
    await ui.getByText(/Mega Charizard X: 8,044/).waitFor()
    assert.equal(await ui.locator(".prec-opcoes li").count(), 3)

    // Não Shiny: as vendas vêm do Mercado pelo processo principal e a conta compara as parecidas.
    await ui.getByLabel("Espécie", { exact: true }).fill("Pikachu")
    await ui.getByRole("checkbox", { name: /^Shiny/ }).uncheck()
    await ui.getByLabel("Nível", { exact: true }).fill("60")
    await ui.getByLabel("Nota do Pokémon", { exact: true }).fill("5")
    await ui.getByRole("heading", { name: "Pikachu", exact: true }).waitFor()
    await ui.getByText(/Nota 5,000, digitada, nível 60\. Comparado com 12 vendas de nota parecida \(±8%\) e nível de 10 a 110, entre as 12 vendas da espécie\./).waitFor()
    assert.equal(await ui.locator(".prec-moedas .prec-cartao").count(), 2)
    assert.match(await ui.locator(".prec-moedas").textContent(), /Em ouro.*mediana de 7 vendas.*Em gemas.*mediana de 5 vendas/s)
    assert.equal(await ui.locator(".prec-tabela tbody tr").count(), 10)
    await ui.getByText("As 10 vendas parecidas mais recentes, de 12.").waitFor()
    assert.match(await ui.locator(".prec-rodape").textContent(), /12 vendas.*até as 3\.000 vendas.*30 dias/)
    assert.ok(mercado.pedidos.some((one) => one.startsWith("/data/mercado-precos/pikachu.json?v=")))

    // Vendas quebradas: avisa e deixa tentar de novo; ao voltar, a resposta boa aparece.
    mercado.quebrado = true
    await ui.getByLabel("Espécie", { exact: true }).fill("Bulbasaur")
    await ui.getByText("O arquivo de vendas do Mercado veio quebrado. Sem as vendas, não há com o que comparar.").waitFor()
    mercado.quebrado = false
    await ui.getByRole("button", { name: "Tentar de novo", exact: true }).click()
    await ui.getByRole("heading", { name: "Bulbasaur", exact: true }).waitFor()
    await ui.locator(".prec-moedas .prec-cartao").first().waitFor()

    // Espécie sem vendas no período.
    await ui.getByLabel("Espécie", { exact: true }).fill("Squirtle")
    await ui.getByText(/Nenhuma venda de Squirtle \(sem ser Shiny\) no Mercado nos últimos 30 dias\./).waitFor()

    // Nome que não existe no catálogo.
    await ui.getByLabel("Espécie", { exact: true }).fill("Pokemon Inexistente")
    await ui.getByText(/Não achei Pokemon Inexistente no catálogo do jogo\./).waitFor()

    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  async congelar() {
    const game = await fakeGame()
    const deck = await launch(game)
    const ana = await deck.add("Ana")
    const [who] = await until("a Ana jogar", () => (game.players.size ? [...game.players.keys()] : undefined))
    await deck.add("Bia")
    // Com uma conta na tela, a Ana ficou fora: parada, com foto e com o jogo andando.
    await until("a foto da Ana", async () => (await deck.state()).accounts[0].photo)
    await until("a Ana sair da janela", async () => (await deck.views()).length === 1)
    // A foto redesenha por um instante. Entre uma e outra, o jogo anda e não há desenho nenhum.
    await until("o jogo andar sem desenhar", async () => {
      const before = { ...game.players.get(who) }
      await wait(1200)
      const after = { ...game.players.get(who) }
      assert.ok(after.n - before.n >= 3, `o jogo andou ${after.n - before.n}`)
      return after.frames === before.frames
    })
    const { photo } = (await deck.state()).accounts[0]
    await until("a foto se renovar", async () => (await deck.state()).accounts[0].photo !== photo)

    await deck.ui.getByRole("button", { name: /^Ana/ }).first().click()
    await until("a Ana aparecer", async () => (await deck.views()).some((one) => one.visible && one.y === 82))
    // Na moldura da Ana: a tela pode levar um instante para trocar de conta.
    await deck.ui.getByRole("region", { name: "Ana", exact: true }).getByRole("button", { name: "Congelar", exact: true }).click()
    await deck.ui.getByText("Congelada, com o jogo rodando").waitFor()
    await until("foto e página fora", async () => (await deck.state()).accounts[0].photo && !(await deck.views()).some((one) => one.visible))
    await deck.ui.getByText("Congelada, com o jogo rodando").click()
    await until("voltar", async () => (await deck.views()).some((one) => one.visible))

    // Remover no meio da foto.
    await deck.ask("freeze", ana.id, true)
    await deck.pick("Ana", "Remover")
    await deck.reply("Remover")
    await until("remover", async () => (await deck.state()).accounts.length === 1)
    await wait(700)
    assert.equal((await deck.state()).accounts[0].status, "open")

    // Com a opção desligada, a conta de fora continua desenhada, mas sem aparecer.
    await deck.ask("settings", { freezeHidden: false })
    await deck.add("Cleo")
    await until("duas páginas na janela", async () => (await deck.views()).length === 2)
    assert.equal((await deck.views()).filter((one) => one.visible).length, 1)
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  async erro() {
    let game = await fakeGame()
    const { port } = game
    const deck = await launch(game)
    await deck.add("Ana")
    await game.stop()
    await deck.ask("reload", (await deck.state()).accounts[0].id)
    await deck.ui.getByText("Não foi possível abrir o jogo").waitFor()
    assert.equal((await deck.state()).accounts[0].photo, null)
    // Nos testes, a nova tentativa vem em meio segundo e mostra a página de novo: vale o momento do erro.
    await until("a página sair da frente do erro", async () => !(await deck.views()).some((one) => one.visible) && (await deck.state()).accounts[0].status === "error")
    await deck.ui.getByRole("button", { name: "Tentar agora" }).click()
    // Mesmo depois de muito tempo sem internet, volta sozinha.
    await wait(6000)
    game = await fakeGame(port)
    await until("voltar", async () => (await deck.state()).accounts[0].status === "open")

    // Site com defeito, e volta sozinho.
    game.server.broken = true
    await deck.ask("reload", (await deck.state()).accounts[0].id)
    await deck.ui.getByText("O site do jogo está com problema").waitFor()
    game.server.broken = false
    await until("voltar sozinho", async () => (await deck.state()).accounts[0].status === "open")

    // A página cai e volta sozinha.
    await deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => one.getURL().startsWith("http")).forcefullyCrashRenderer())
    await deck.ui.getByText("A página do jogo fechou sozinha").waitFor()
    await until("voltar da queda", async () => (await deck.state()).accounts[0].status === "open")
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  // Cada caso saiu da revisão do código. Eles rodam todos e mostram juntos o que falhou.
  async recuperar() {
    const game = await fakeGame()
    const deck = await launch(game)
    const ana = await deck.add("Ana")
    const inPage = (code) => deck.app.evaluate(({ webContents }, code) => webContents.getAllWebContents().find((one) => one.getURL().startsWith("http")).mainFrame.executeJavaScript(code, true), code)
    const tell = (event) => deck.app.evaluate(({ webContents }, event) => void webContents.getAllWebContents().find((one) => one.getURL().startsWith("http")).emit(event), event)
    const count = async () => Number(await inPage("document.getElementById('n').textContent"))
    const status = async () => (await deck.state()).accounts[0].status
    const open = () => until("a conta aberta", async () => (await status()) === "open", 9000)
    const failed = []
    const check = async (name, run) => { try { await run() } catch (error) { failed.push(`${name}: ${error.message}`) } }

    await check("travada que volta não é recarregada", async () => {
      await until("contar", async () => (await count()) >= 4)
      await tell("unresponsive")
      await until("o erro", async () => (await status()) === "error")
      const before = await count()
      await tell("responsive")
      await until("voltar na hora", async () => (await status()) === "open", 300)
      await wait(900)
      assert.ok((await count()) > before, "a página foi recarregada")
    })
    await check("travada de vez ganha um processo novo", async () => {
      await open()
      const pid = () => deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => one.getURL().startsWith("http"))?.getOSProcessId())
      const before = await pid()
      await tell("unresponsive")
      await until("outro processo", async () => (await status()) === "open" && (await pid()) !== before, 9000)
    })
    await check("página que pede confirmação para sair recarrega", async () => {
      await open()
      await inPage("window.velha = true; addEventListener('beforeunload', (event) => event.preventDefault())")
      // Há uma entrada paga em uso: se a pessoa escolhe ficar, nada muda.
      await deck.ask("reload", ana.id)
      await deck.reply("Ficar no jogo")
      await open()
      assert.equal(await inPage("window.velha === true"), true)
      await deck.pick("Ana", "Fechar")
      // Duas saídas pedidas com a mesma pergunta na tela: é uma pergunta só, e ela fica por cima do jogo.
      await (await deck.layer()).getByRole("alertdialog").waitFor()
      await deck.app.evaluate(({ app, BrowserWindow }) => { BrowserWindow.getAllWindows()[0].hide(); setTimeout(() => app.quit(), 0) })
      await wait(700)
      await deck.app.evaluate(({ app }) => void setTimeout(() => app.quit(), 0))
      await until("a janela voltar com a pergunta", () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()))
      await deck.ask("cover", true)
      await deck.ask("cover", false)
      await wait(300)
      assert.ok(await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.at(-1).webContents.getURL().endsWith("#camada")), "a camada por cima")
      assert.equal(await (await deck.layer()).getByRole("alertdialog").count(), 1)
      // Desistir com Esc também é ficar.
      await (await deck.layer()).keyboard.press("Escape")
      await wait(300)
      assert.equal(await inPage("window.velha === true"), true)
      await deck.app.evaluate(({ app }) => void setTimeout(() => app.quit(), 0))
      await deck.reply("Ficar no jogo")
      await wait(500)
      assert.equal(await inPage("window.velha === true"), true)
      await deck.ask("reload", ana.id)
      await deck.reply("Sair mesmo assim")
      await until("página nova", async () => (await status()) === "open" && !(await inPage("window.velha === true")), 5000)
    })
    await check("recarregar não rouba o teclado", async () => {
      await open()
      // Quem está com o teclado é a interface. Uma conta que carrega não pode tomá-lo.
      await deck.app.evaluate(({ BrowserWindow, webContents }) => {
        const page = webContents.getAllWebContents().find((one) => one.getURL().startsWith("http"))
        globalThis.stolen = 0
        BrowserWindow.getAllWindows()[0].webContents.focus()
        page.on("focus", () => globalThis.stolen++)
      })
      await deck.ask("reload", ana.id)
      await wait(300)
      await open()
      await wait(300)
      assert.equal(await deck.app.evaluate(() => globalThis.stolen), 0)
    })
    await check("janela aberta pelo jogo fecha junto com a conta", async () => {
      await open()
      const windows = () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
      await inPage("void window.open('/')")
      await until("a janela", async () => (await windows()) === 2)
      await deck.pick("Ana", "Fechar")
      await until("as duas fecharem", async () => (await windows()) === 1, 3000)
    })
    await deck.quit()
    await check("abrir escondido não mostra a janela maximizada", async () => {
      const file = path.join(deck.data, "janela.json")
      writeFileSync(file, JSON.stringify({ x: 50, y: 50, width: 1100, height: 700, maximized: true }))
      const again = await launch(game, deck.data, ["--escondido"])
      await wait(800)
      const seen = await again.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())
      await again.quit()
      assert.equal(seen, false)
    })
    await game.stop()
    assert.deepEqual(failed, [])
  },

  async janela() {
    const game = await fakeGame()
    const deck = await launch(game)
    for (const name of ["Ana", "Bia", "Caio"]) await deck.add(name)
    for (const [size, count] of [[2, 2], [4, 3], [1, 1]]) {
      await deck.ui.getByRole("button", { name: size === 1 ? "Ver 1 conta" : `Ver ${size} contas` }).click()
      await until(`grade de ${size}`, async () => (await deck.views()).filter((one) => one.visible).length === count)
    }
    await deck.ask("layout", 4)
    // As páginas ficam exatamente dentro das molduras.
    await until("páginas nas molduras", async () => {
      const cells = await deck.ui.evaluate(() => [...document.querySelectorAll(".cell:not(.empty)")].map((one) => one.getBoundingClientRect().toJSON()))
      const views = (await deck.views()).filter((one) => one.visible)
      return views.length === 3 && views.every((one) => cells.some((cell) => one.x === cell.x + 1 && one.y === cell.y + 34 && one.width === cell.width - 2 && one.height === cell.height - 35))
    })
    // Na menor janela, um nome comprido não empurra os botões para fora.
    await deck.ask("rename", (await deck.state()).accounts[0].id, "Conta com um nome comprido demais da conta")
    await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(960, 600))
    await wait(400)
    assert.deepEqual(await deck.ui.evaluate(() => [...document.querySelectorAll(".cell header")].filter((one) => one.getBoundingClientRect().right > one.parentElement.getBoundingClientRect().right).length), 0)
    // Nos ajustes, nenhuma página fica por cima.
    await deck.ui.getByRole("button", { name: "Ajustes" }).click()
    await until("páginas saírem da frente", async () => !(await deck.views()).some((one) => one.visible))
    // Uma aba por assunto, pelo mouse e pelo teclado.
    await deck.ui.getByRole("tab", { name: "Contas", selected: true }).press("ArrowRight")
    await deck.ui.getByText("Seguir os streamers do PokeIdle").waitFor()
    assert.equal(await deck.ui.getByRole("switch").count(), 2)
    await deck.ui.getByRole("switch", { name: /Ocultar os canais na lateral/ }).click()
    await until("guardar a lateral", async () => (await deck.state()).settings.hideFarmed)
    await deck.ui.getByRole("tab", { name: "Avisos" }).click()
    await deck.ui.getByRole("switch", { name: /Uma conta caiu/ }).click()
    await until("guardar", async () => !(await deck.state()).settings.noticeFall)
    await deck.ui.keyboard.press("Escape")
    await until("páginas voltarem", async () => (await deck.views()).filter((one) => one.visible).length === 3)

    // Fechar a janela só esconde, e o jogo segue.
    await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    assert.equal(await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false)
    const sum = () => [...game.players.values()].reduce((all, one) => all + one.n, 0)
    const before = sum()
    await wait(1200)
    assert.ok(sum() - before >= 9, `andou ${sum() - before}`)

    // O app não entrega nada seu para a página do jogo.
    const leaks = await deck.app.evaluate(({ webContents }) => Promise.all(webContents.getAllWebContents().filter((one) => one.getURL().startsWith("http")).map((one) => one.mainFrame.executeJavaScript("typeof window.deck + typeof window.require + typeof window.process"))))
    assert.ok(leaks.every((one) => one === "undefinedundefinedundefined"))
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  async perfil() {
    const game = await fakeGame()
    const deck = await launch(game)
    const { ui } = deck
    const inPage = (index, code) => deck.app.evaluate(async ({ webContents }, [index, code]) => {
      const pages = webContents.getAllWebContents().filter((one) => one.getURL().startsWith("http")).sort((a, b) => a.id - b.id)
      return pages[index].mainFrame.executeJavaScript(code)
    }, [index, code])
    const names = async () => (await deck.state()).accounts.map((one) => one.name)
    // Uma conta nova já vem com nome, sem perguntar nada.
    await ui.getByRole("button", { name: "Adicionar conta" }).first().click()
    await until("a conta abrir", async () => (await deck.state()).accounts[0]?.status === "open")
    assert.deepEqual(await names(), ["Conta 1"])
    // Ao entrar no jogo, o nick vira o nome. Se ele muda, o nome acompanha.
    await inPage(0, "localStorage.setItem('nick', 'Ash_Ketchum')")
    await until("o nick", async () => (await names())[0] === "Ash_Ketchum")
    await ui.getByText("Conta identificada: Ash_Ketchum").waitFor()
    // Esc desiste. Enter guarda, e daí em diante o nick não mexe mais.
    const row = ui.getByRole("button", { name: /^Ash_Ketchum,/ })
    await row.dblclick()
    await ui.getByLabel("Nome da conta").fill("nada disso")
    await ui.keyboard.press("Escape")
    await wait(200)
    assert.deepEqual(await names(), ["Ash_Ketchum"])
    await ui.getByText("Ash_Ketchum", { exact: true }).last().dblclick()
    await ui.getByLabel("Nome da conta").fill("Principal")
    await ui.keyboard.press("Enter")
    await until("o nome escolhido", async () => (await names())[0] === "Principal")
    await inPage(0, "localStorage.setItem('nick', 'Outro')")
    await wait(1200)
    assert.deepEqual(await names(), ["Principal"])
    // Apagar o nome volta ao nick.
    await ui.getByRole("button", { name: /^Principal,/ }).dblclick()
    await ui.getByLabel("Nome da conta").fill("")
    await ui.keyboard.press("Enter")
    await until("voltar ao nick", async () => (await names())[0] === "Outro")
    // Memória de cada conta e do app.
    // Quem entra por Google ou Discord só tem o nick junto da sessão. O token não aparece em lugar nenhum do app.
    await ui.getByRole("button", { name: "Adicionar conta" }).first().click()
    await until("a segunda conta", async () => (await deck.state()).accounts[1]?.status === "open")
    await inPage(1, "localStorage.setItem('sessao', JSON.stringify({ nick: 'Misty', token: 'segredo-do-teste' }))")
    await until("o nick do Google", async () => (await names())[1] === "Misty")
    assert.ok(!JSON.stringify(await deck.state()).includes("segredo-do-teste"))
    await deck.ask("rename", (await deck.state()).accounts[1].id, "Bia")
    const sizes = () => ui.evaluate(() => [...document.querySelectorAll(".account .size")].map((one) => one.textContent))
    const measured = async () => (await sizes()).length === 3 && (await sizes()).every((one) => /^[\d.]+ MB$/.test(one))
    // Minimizada, a janela não mede nada. Ao voltar, os números aparecem na hora.
    await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
    await deck.add("Caio")
    await wait(2500)
    assert.equal((await sizes())[2], "", "minimizada, não mede")
    await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())
    await until("a memória de cada conta", measured, 1_000)
    assert.match(await ui.textContent(".total"), /^[\d.]+ MB no total$/)
    // Arrastar muda a ordem.
    await ui.getByRole("button", { name: /^Caio,/ }).dragTo(ui.getByRole("button", { name: /^Outro,/ }))
    await until("a ordem nova", async () => (await names()).join() === "Caio,Outro,Bia")
    // Tudo começa na mesma linha: logo, contas e rodapé.
    const lefts = await ui.evaluate(() => [...document.querySelectorAll(".side .lead")].map((one) => Math.round(one.getBoundingClientRect().left)))
    assert.equal(new Set(lefts).size, 1, `colunas em ${lefts}`)
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  async lives() {
    const game = await fakeGame()
    const { box } = game
    for (const one of ["twitch:bia", "twitch:caio", "twitch:duda", "kick:eva"]) box.live.add(one)
    let deck = await launch(game)
    let { ui } = deck
    const farm = async (platform = "twitch") => (await deck.state()).lives[platform]
    const watching = async (platform) => (await farm(platform)).channels.filter((one) => one.watching).map((one) => one.name).join()
    const windows = () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    const row = (name) => ui.locator(".lives-now li, .channels li").filter({ has: ui.getByText(new RegExp(`^${name}$`, "i")) })
    const inside = () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter((one) => one.webContents && /(twitch|kick)\/\w/.test(one.webContents.getURL())).length)
    let site
    const add = async (...names) => {
      await deck.fold(site, "Adicionar canal")
      for (const name of names) {
        await site.getByRole("textbox", { name: /^Canal da/ }).fill(name)
        await site.getByRole("button", { name: "Adicionar", exact: true }).click()
        await until(`${name} na lista`, async () => (await site.getByRole("textbox", { name: /^Canal da/ }).inputValue()) === "")
      }
    }

    site = await deck.farm("Twitch")
    await add("ana", "twitch.tv/Bia", "@caio", "https://www.twitch.tv/duda")
    assert.equal(await deck.ask("addChannel", "twitch", "bia"), "Esse canal já está na lista.")
    assert.equal(await deck.ask("addChannel", "twitch", "https://kick.com/eva"), "Escreva o nome ou o link de um canal da Twitch.")
    await until("saber quem está ao vivo", async () => (await farm()).channels.map((one) => one.live).join() === "false,true,true,true")
    assert.equal(await watching(), "", "sem login, nada abre")
    assert.equal(box.opened.length, 0)

    // Entrar abre uma janela do site, que se fecha sozinha.
    await ui.getByRole("button", { name: "Entrar na Twitch" }).click()
    await until("a janela de login", async () => (await windows()) === 2)
    await site.getByRole("button", { name: "Sair" }).waitFor()
    await until("a janela fechar", async () => (await windows()) === 1)
    await until("os dois primeiros ao vivo", async () => (await watching()) === "bia,caio")
    assert.equal(await inside(), 0, "as lives ficam fora da janela")
    await until("pontos, baús e tempo", async () => { const { today } = await farm(); return today.points >= 120 && today.chests === 2 && today.watched > 1000 })
    await until("a menor qualidade", async () => (await farm()).channels.filter((one) => one.watching).every((one) => one.height === 160))
    // Cada live farmada mostra a imagem do vídeo, a qualidade, a memória e quanto rendeu.
    await until("os números das lives", () => ui.evaluate(() => [...document.querySelectorAll(".lives-now:not(.queue) li")].filter((one) => /Assistindo há (menos de )?\d+ min/.test(one.textContent) && /\+[1-9]/.test(one.textContent) && /160p[^]*[\d.]+ MB/.test(one.querySelector(".text").title)).length === 2))
    const queue = () => ui.evaluate(() => [...document.querySelectorAll(".queue li")].map((one) => `${one.querySelector(".place").textContent}:${one.querySelector(".name").textContent.toLowerCase()}`).join())
    assert.equal(await queue(), "1:duda")
    assert.deepEqual(await ui.evaluate(() => [...document.querySelectorAll(".farmed .name")].map((one) => one.textContent.toLowerCase())), ["bia", "caio"], "a lateral diz quem está sendo assistido")
    // Com os canais ocultos, sobra o site e o que ele rendeu hoje.
    const hide = ui.getByRole("button", { name: "Ocultar os canais" })
    await hide.click()
    await until("só o site na lateral", () => ui.evaluate(() => { const rows = [...document.querySelectorAll(".farmed li")]; return rows.length === 1 && /^Twitch\+[\d.]+ hoje$/.test(rows[0].textContent) }))
    assert.equal(await ui.evaluate(() => /bia|caio/i.test(document.querySelector(".side .farmed").parentElement.innerHTML)), false, "nenhum canal na lateral")
    await shoot(deck, "canais-ocultos")
    await hide.click()
    await until("os canais de volta", () => ui.evaluate(() => document.querySelectorAll(".farmed li").length === 2))

    // Menos lives ao mesmo tempo, nenhuma, e de volta às duas.
    const most = site.getByRole("button", { name: /^Lives ao mesmo tempo/ })
    await deck.choose(most, "1 live por vez")
    await until("só a primeira", async () => (await watching()) === "bia")
    await deck.choose(most, "Nenhuma live")
    await until("nenhuma", async () => (await watching()) === "")
    await deck.choose(most, "2 lives por vez")
    await until("as duas de novo", async () => (await watching()) === "bia,caio")

    // O histórico mostra o dia de hoje pelo mouse e pelo teclado.
    await deck.fold(site, "Pontos")
    await site.locator(".slot").last().hover()
    await site.locator(".history header").filter({ hasText: /sexta|sábado|domingo|segunda|terça|quarta|quinta/ }).filter({ hasText: /pontos, 2 baús/ }).waitFor()
    await site.locator(".plot").focus()
    await ui.keyboard.press("ArrowLeft")
    await ui.keyboard.press("ArrowLeft")
    await site.locator(".history header").filter({ hasText: "0 pontos" }).waitFor()

    // Um sai do ar e entra o próximo. Quem entra ao vivo depois espera na fila, e a pessoa pode furar a fila.
    box.live.delete("twitch:bia")
    await until("o próximo", async () => (await watching()) === "caio,duda")
    box.live.add("twitch:ana")
    await until("a fila", async () => (await queue()) === "1:ana")
    assert.equal(await watching(), "caio,duda")
    await row("ana").getByRole("button", { name: "Assistir", exact: true }).click()
    await until("furar a fila", async () => (await watching()) === "ana,caio")
    box.live.add("twitch:bia")
    await until("dois na fila", async () => (await queue()) === "1:bia,2:duda")
    await row("duda").dragTo(row("bia"))
    await until("a ordem nova", async () => (await queue()) === "1:duda,2:bia")
    assert.equal(await watching(), "ana,caio", "arrastar na fila não troca quem está na vez")
    await row("caio").getByRole("button", { name: "Pular", exact: true }).click()
    await until("o próximo entra", async () => (await watching()) === "ana,duda" && (await queue()) === "1:bia,2:caio")
    box.live.delete("twitch:bia")
    await until("sair da fila", async () => (await queue()) === "1:caio")

    // Abrir o canal mostra a mesma página, e voltar a esconde sem parar o farm.
    await row("duda").getByRole("button", { name: /^Abrir canal/ }).click()
    await until("a página na janela", async () => (await inside()) === 1)
    await ui.getByRole("button", { name: "Voltar" }).click()
    await until("a página fora da janela", async () => (await inside()) === 0)
    assert.equal(await watching(), "ana,duda")

    // Gastar pontos não desconta do que foi ganho.
    const spend = () => deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => one.getURL().endsWith("/duda")).mainFrame.executeJavaScript("points = 5"))
    const before = (await farm()).today.points
    await spend()
    await wait(1200)
    assert.ok((await farm()).today.points >= before)

    // A Kick: outro login, 160p desde o começo, e um canal sem pontos descansa.
    site = await deck.farm("Kick")
    box.noPoints.add("fabi")
    box.live.add("kick:fabi")
    box.official.add("eva")
    // Vários de uma vez, com um que não serve.
    await deck.fold(site, "Adicionar canal")
    await site.getByRole("textbox", { name: /^Canal da/ }).fill("fabi, kick.com/Eva https://twitch.tv/x")
    await site.getByRole("button", { name: "Adicionar", exact: true }).click()
    await ui.getByText("Não reconheci: https://twitch.tv/x.").waitFor()
    await site.getByRole("textbox", { name: /^Canal da/ }).fill("")
    await until("as recompensas", async () => (await farm("kick")).channels.every((one) => one.packs))
    assert.deepEqual((await farm("kick")).channels.map((one) => [one.title, one.packs?.length ?? null]), [["Fabi", 0], ["Eva", 4]])
    // As escolhas da troca ficam guardadas. Ela começa desligada.
    assert.equal((await deck.state()).lives.exchange.on, false)
    await ui.getByRole("button", { name: /^Qual bônus/ }).click()
    await (await deck.layer()).getByRole("menuitemradio", { name: "+15% de chance de shiny" }).click()
    await ui.getByLabel("Pontos para guardar em cada canal").fill("1.500")
    await ui.keyboard.press("Enter")
    await until("guardar as escolhas", async () => { const { kind, keep } = (await deck.state()).lives.exchange; return kind === "shiny" && keep === 1500 })
    await ui.getByRole("button", { name: "Entrar na Kick" }).click()
    await until("as duas da Kick", async () => (await watching("kick")) === "fabi,eva")
    await until("160p na Kick", async () => (await farm("kick")).channels[1].height === 160)
    await site.getByText("Este canal não mostra pontos.").waitFor()
    assert.equal(await watching("kick"), "eva")

    // Vídeo parado: recarrega, e volta.
    const opened = box.opened.filter((one) => one === "kick:eva").length
    await deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => one.getURL().endsWith("/eva")).mainFrame.executeJavaScript("video.srcObject = null"))
    await until("recarregar a parada", async () => box.opened.filter((one) => one === "kick:eva").length > opened && (await watching("kick")) === "eva")

    // Sem internet, a lista não muda e nada vai para o castigo.
    box.down = true
    await wait(2600)
    assert.equal((await farm("kick")).channels[1].live, true)
    assert.equal((await farm("kick")).channels[1].resting, false)
    box.down = false
    await until("voltar com a internet", async () => (await watching("kick")).includes("eva"))

    // Pausar fecha tudo, e a pausa continua ao reabrir.
    await ui.getByRole("switch", { name: "Farm", exact: true }).click()
    await until("parar", async () => (await watching("kick")) + (await watching()) === "")
    const kept = (await farm()).today
    await deck.quit()
    deck = await launch(game, deck.data)
    ui = deck.ui
    await wait(1500)
    assert.equal((await deck.state()).lives.paused, true)
    assert.equal(await watching(), "")
    assert.deepEqual((await farm()).today, kept)
    await deck.farm("Twitch")
    assert.equal((await farm()).signed, true)
    assert.deepEqual((await deck.state()).lives.exchange, { on: false, kind: "shiny", keep: 1500, hours: 10 })
    await ui.getByRole("switch", { name: "Farm", exact: true }).click()
    await until("retomar", async () => (await watching()) === "ana,duda")

    // Verificação de humano: o app para e chama a pessoa.
    box.human.add("kick")
    for (const name of ["eva", "fabi"]) await deck.ask("removeChannel", "kick", name)
    await deck.ask("addChannel", "kick", "eva")
    await until("o aviso da verificação", async () => /verificação de humano/.test((await farm("kick")).problem ?? ""))
    box.human.clear()
    await deck.ask("showChannel", "kick", "eva")
    await until("a verificação resolvida", async () => (await farm("kick")).problem === null)
    await deck.ask("showChannel", "kick", null)

    // Sair apaga o login e para.
    await deck.ask("signOut", "twitch")
    await until("sair", async () => !(await farm()).signed && (await watching()) === "")
    assert.deepEqual(box.leaked, [], "a consulta de quem está ao vivo foi com o login")
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  /** O resgate automático: no canal certo, pelo bônus certo, e só quando o saldo cai de verdade. */
  async resgate() {
    const game = await fakeGame()
    const { box } = game
    for (const one of ["twitch:lia", "kick:eva", "kick:gabi", "kick:hugo"]) box.live.add(one)
    for (const one of ["eva", "gabi", "hugo"]) box.official.add(one)
    box.start = 250
    let deck = await launch(game)
    const { ui } = deck
    const lives = async () => (await deck.state()).lives
    const channel = async (platform, name) => (await lives())[platform].channels.find((one) => one.name === name)
    await deck.add("Ana")
    // A Lia é streamer do PokeIdle. Na Twitch, só eles têm o bônus.
    await deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => /^http:..127.0.0.1:\d+.$/.test(one.getURL())).mainFrame.executeJavaScript("document.body.insertAdjacentHTML('beforeend', '<div id=tw-corpo><a class=\"tw-canal com-pontos\" href=\"https://www.twitch.tv/lia\"><span class=tw-canal-nome>Lia</span></a></div>')"))
    await until("a Lia na lista", async () => !!(await channel("twitch", "lia"))?.packs?.length)
    await deck.ask("addChannel", "kick", "eva")
    for (const platform of ["twitch", "kick"]) await deck.ask("signIn", platform)
    await until("assistir", async () => (await channel("twitch", "lia")).watching && (await channel("kick", "eva")).watching)
    // O Hugo juntou pontos e voltou para a fila.
    await deck.ask("setMost", "kick", 1)
    await deck.ask("addChannel", "kick", "hugo")
    await deck.ask("farmNow", "kick", "hugo")
    await until("o saldo do Hugo", async () => (await channel("kick", "hugo")).points >= 200)
    await deck.ask("farmNow", "kick", "eva")
    await until("a Eva de volta", async () => (await channel("kick", "eva")).watching && !(await channel("kick", "hugo")).watching)
    assert.deepEqual(box.redeemed, [], "desligado, nada é resgatado")

    // Ligar resgata nos dois. A Twitch custa 300 e mostra uma apresentação antes. O limite do dia segura o resto.
    await deck.farm("Kick")
    await deck.choose(ui.getByRole("button", { name: /^Limite por dia/ }), "3 h")
    await ui.getByRole("switch", { name: "Resgatar bônus do PokeIdle" }).click()
    await until("um resgate em cada canal, com o da fila", () => ["twitch:lia", "kick:eva", "kick:hugo"].every((one) => box.redeemed.some((done) => done.startsWith(one + ":Bônus +15% XP PokeIdle"))), 40_000)
    await until("as horas do dia", async () => (await lives()).hours === 3, 40_000)
    const done = [...box.redeemed]
    assert.ok(done.every((one) => /:Bônus \+15% XP PokeIdle( \(3h\))?$/.test(one)), done.join())
    await wait(4000)
    assert.deepEqual(box.redeemed, done, "passou do limite do dia")
    assert.ok((await channel("kick", "eva")).watching, "o farm continua depois do resgate")
    await until("a visita ao Hugo terminar", async () => !(await channel("kick", "hugo")).watching)
    assert.deepEqual((await lives()).kick.now, ["eva"], "ninguém perdeu a vez")
    await deck.ask("removeChannel", "kick", "hugo")
    await deck.farm("Kick")
    await ui.getByText("3 de 3 h resgatadas hoje").waitFor()
    await ui.getByRole("button", { name: "Dashboard", exact: true }).click()
    await ui.locator(".event").filter({ hasText: /Bônus resgatado: \d h de \+15% de XP, com os pontos de (Lia|Eva)/ }).first().waitFor()

    // Um botão que não faz nada: o saldo não cai, nada é contado, e depois de 3 falhas a troca se desliga e avisa.
    await deck.ask("removeChannel", "kick", "eva")
    await deck.ask("removeChannel", "twitch", "lia")
    box.stuck.add("gabi")
    await deck.ask("setExchange", { hours: 24 })
    await deck.ask("addChannel", "kick", "gabi")
    await until("desligar sozinha", async () => (await lives()).exchange.on === false, 55_000)
    assert.equal((await lives()).hours, 3)
    assert.match((await lives()).refused, /falhou 3 vezes/)
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  /** A lista de streamers que o jogo mostra, e o farm sem conta vinculada. */
  async streamers() {
    const game = await fakeGame()
    const { box } = game
    for (const one of ["twitch:lia", "twitch:bia", "kick:eva"]) box.live.add(one)
    let deck = await launch(game)
    let { ui } = deck
    const farm = async (platform = "twitch") => (await deck.state()).lives[platform]
    const names = async (platform) => (await farm(platform)).channels.map((one) => one.name).join()
    /** O lado de um site, com a contagem de quem está online. */
    const row = (platform) => ui.getByRole("region", { name: platform, exact: true }).locator("header").first()
    await deck.add("Ana")
    // A mesma marcação que o jogo usa nas janelas Twitch e Kick.
    const show = (platform, rows) => deck.app.evaluate(({ webContents }, [platform, rows]) => {
      const [box, css, site] = platform === "twitch" ? ["tw-corpo", "tw-canal", "https://www.twitch.tv/"] : ["kk-corpo", "kk-canal", "https://kick.com/"]
      const html = rows.map(([name, title, live, on]) => '<a class="' + css + (live ? " ao-vivo" : "") + (on ? " com-pontos" : "") + '" href="' + site + name + '"><span class="' + css + '-nome">' + title + "</span></a>").join("")
      const page = webContents.getAllWebContents().find((one) => /^http:..127.0.0.1:\d+.$/.test(one.getURL()))
      return page.mainFrame.executeJavaScript("document.getElementById('" + box + "')?.remove(); document.body.insertAdjacentHTML('beforeend', " + JSON.stringify('<div id="' + box + '">' + html + "</div>") + ")")
    }, [platform, rows])
    const hide = () => deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => /^http:..127.0.0.1:\d+.$/.test(one.getURL())).mainFrame.executeJavaScript("document.querySelectorAll('#tw-corpo, #kk-corpo').forEach((one) => one.remove())"))

    await deck.ask("addChannel", "twitch", "bia")
    await show("twitch", [["caio", "Caio", false, false], ["Lia", "Lia TV", true, true], ["bia", "Bia", true, true], ["duda", "Duda", false, true]])
    await show("kick", [["eva", "Eva", true, true], ["gabi", "Gabi", false, true]])
    await until("a lista da Twitch", async () => (await names("twitch")) === "bia,lia,duda,caio")
    await until("a lista da Kick", async () => (await names("kick")) === "eva,gabi")
    await hide()
    assert.deepEqual((await farm()).channels.map((one) => one.partner), ["on", "on", "on", "waiting"])
    await deck.farm("Twitch")
    await row("Twitch").filter({ hasText: "2 online" }).waitFor()
    await row("Kick").filter({ hasText: "1 online" }).waitFor()
    box.live.add("kick:gabi")
    await row("Kick").filter({ hasText: "2 online" }).waitFor()

    // Sem conta, ligar o farm pede para vincular. Desistir deixa desligado.
    const toggle = ui.getByRole("switch", { name: "Farm", exact: true })
    const on = async () => String(await toggle.isChecked())
    const windows = () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    assert.equal(await on(), "false")
    await toggle.click()
    await deck.reply("Agora não")
    await wait(300)
    assert.equal(await on(), "false")
    assert.equal(await windows(), 1)
    await deck.ask("farm", false)
    await toggle.click()
    if (shots) await shoot(deck, "vincular")
    await deck.reply("Entrar na Kick")
    await until("ligar depois do login", async () => (await on()) === "true")
    await until("assistir a quem está ao vivo", async () => (await farm("kick")).channels.filter((one) => one.watching).length === 2)
    assert.equal((await farm()).channels.filter((one) => one.watching).length, 0, "a Twitch não foi vinculada")

    await until("a janela de login fechar", async () => (await windows()) === 1)
    if (shots) {
      const size = (width, height) => deck.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
      await size(1280, 860)
      await deck.farm("Twitch")
      await shoot(deck, "streamers")
      await ui.getByRole("button", { name: "Ajustes" }).click()
      for (const tab of ["Contas", "Farm", "Computador", "Avisos", "Atalhos", "O app"]) {
        await ui.getByRole("tab", { name: tab }).click()
        await shoot(deck, `ajustes-${tab}`)
      }
      await size(960, 600)
      await shoot(deck, "ajustes-pequena")
      await deck.farm("Twitch")
    }
    // Desligado, nada toca, mas a contagem continua.
    await toggle.click()
    await until("desligar", async () => !(await farm("kick")).channels.some((one) => one.watching))
    box.live.delete("kick:gabi")
    await row("Kick").filter({ hasText: "1 online" }).waitFor()

    // O que a pessoa tira não volta, quem sai do jogo sai daqui, e o que ela pôs fica. Tudo isso vale ao reabrir.
    await deck.ask("removeChannel", "twitch", "duda")
    await show("twitch", [["lia", "Lia TV", true, true], ["duda", "Duda", false, true], ["nina", "Nina", false, true]])
    await until("a lista nova", async () => (await names("twitch")) === "bia,lia,nina")
    await deck.quit()
    deck = await launch(game, deck.data)
    ui = deck.ui
    assert.equal(await names("twitch"), "bia,lia,nina")
    assert.deepEqual((await farm()).partners, { total: 3, live: (await farm()).partners.live, synced: true })
    await deck.farm("Twitch")
    await row("Twitch").filter({ hasText: "2 online" }).waitFor()

    // Sem seguir o jogo, a lista é só da pessoa.
    await deck.ask("settings", { syncChannels: false })
    await until("o jogo abrir", async () => (await deck.state()).accounts[0].status === "open")
    await show("twitch", [["lia", "Lia TV", true, true], ["otto", "Otto", false, true]])
    await until("a contagem nova", async () => (await farm()).partners.total === 2)
    assert.equal(await names("twitch"), "bia,lia,nina")
    await deck.ask("settings", { syncChannels: true })
    await until("seguir de novo", async () => (await names("twitch")) === "bia,lia,otto")
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  // Cada caso saiu da revisão do código das lives. Eles rodam todos e mostram juntos o que falhou.
  async livesrevisao() {
    const game = await fakeGame()
    const { box } = game
    for (const one of ["twitch:bia", "twitch:caio", "kick:eva", "kick:gabi"]) box.live.add(one)
    let deck = await launch(game)
    const farm = async (platform = "twitch") => (await deck.state()).lives[platform]
    const channel = async (platform, name) => (await farm(platform)).channels.find((one) => one.name === name)
    const inPage = (end, code) => deck.app.evaluate(({ webContents }, [end, code]) => webContents.getAllWebContents().find((one) => new RegExp("/(twitch|kick)/" + end + "$").test(one.getURL()))?.mainFrame.executeJavaScript(code, true), [end, code])
    const opened = (key) => box.opened.filter((one) => one === key).length
    const failed = []
    const check = async (name, run) => { try { await run() } catch (error) { failed.push(`${name}: ${error.message.split("\n")[0]}`) } }
    for (const [platform, ...names] of [["twitch", "bia", "caio"], ["kick", "eva"]]) {
      for (const name of names) await deck.ask("addChannel", platform, name)
      await deck.ask("signIn", platform)
    }
    await until("assistir aos três", async () => (await channel("twitch", "bia")).watching && (await channel("twitch", "caio")).watching && (await channel("kick", "eva")).watching)
    await until("pontos", async () => (await farm()).today.points > 100)

    await check("o saldo de outro canal não é ganho", async () => {
      box.start = 50_000
      const before = (await farm()).today.points
      await inPage("bia", "history.pushState(0, '', 'outro'), points = 50000, draw()")
      await wait(1500)
      box.start = 100
      const gained = (await farm()).today.points - before
      assert.ok(gained < 2000, `contou ${gained}`)
      await until("voltar ao canal certo", async () => (await channel("twitch", "bia")).watching && (await inPage("bia", "1")) === 1, 6000)
    })
    await check("um saldo que pisca em zero não vira ganho", async () => {
      await until("assistir", async () => (await channel("kick", "eva")).watching)
      await inPage("eva", "points = 30000, value.textContent = points")
      await wait(900)
      const before = (await farm("kick")).today.points
      await inPage("eva", "(() => { const now = value.textContent; value.textContent = 0; setTimeout(() => value.textContent = now, 250) })()")
      await wait(900)
      // O mesmo com a página recém-aberta: primeiro "0", depois o saldo de verdade.
      await inPage("bia", "points = 0, draw(), setTimeout(() => { points = 40000; draw() }, 250), 0")
      const twitch = (await farm()).today.points
      await deck.ask("removeChannel", "twitch", "bia")
      await deck.ask("addChannel", "twitch", "bia")
      await until("voltar", async () => (await channel("twitch", "bia")).points !== null)
      assert.ok((await farm()).today.points - twitch < 2000)
      const gained = (await farm("kick")).today.points - before
      assert.ok(gained < 1000, `contou ${gained}`)
    })
    await check("uma leitura sem saldo não põe o canal de castigo", async () => {
      await wait(1800)
      await inPage("eva", "value.parentElement.hidden = true, value.removeAttribute('data-testid'), setTimeout(() => value.setAttribute('data-testid', 'channel-points-value'), 700), 0")
      await wait(900)
      assert.equal((await channel("kick", "eva")).resting, false)
    })
    await check("uma verificação que passa sozinha não para o farm", async () => {
      await inPage("caio", "document.title = 'Just a moment...', setTimeout(() => document.title = 'caio', 500), 0")
      await wait(800)
      assert.equal((await farm()).problem, null)
      assert.equal((await channel("twitch", "bia")).watching, true)
    })
    await check("canal aberto não recarrega nem volta a tocar sozinho", async () => {
      await deck.ask("cover", true)
      await deck.ask("showChannel", "twitch", "caio")
      await until("abrir", async () => (await deck.state()).lives.shown?.name === "caio")
      await wait(500)
      const before = opened("twitch:caio")
      await inPage("caio", "video.pause()")
      await wait(3200)
      assert.equal(opened("twitch:caio"), before, "recarregou")
      assert.equal(await inPage("caio", "video.paused"), true, "voltou a tocar")
    })
    await check("sair da tela de lives esconde e silencia o canal", async () => {
      await deck.ask("cover", false)
      await until("esconder", async () => (await deck.state()).lives.shown === null, 2000)
      const loud = await deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((one) => /(twitch|kick)\/\w/.test(one.getURL()) && !one.isAudioMuted()).length)
      assert.equal(loud, 0)
    })
    await check("a qualidade da Kick volta a 160p", async () => {
      await deck.ask("showChannel", "kick", "eva")
      await wait(400)
      await inPage("eva", "sessionStorage.stream_quality = '1080', canvas.height = 1080")
      await deck.ask("showChannel", "kick", null)
      await until("160p de novo", async () => (await channel("kick", "eva")).height === 160, 7000)
    })
    await check("sem resposta do site, a tela diz o motivo", async () => {
      box.noApi = true
      await deck.ask("addChannel", "kick", "gabi")
      await until("o motivo", async () => /está ao vivo/.test((await channel("kick", "gabi")).error ?? ""), 7000)
      box.noApi = false
      await until("voltar", async () => (await channel("kick", "gabi")).error === null, 4000)
    })
    await check("a Kick que saiu da conta avisa", async () => {
      box.out.add("kick")
      await inPage("eva", "location.reload()")
      await until("o aviso", async () => /Entre de novo/.test((await farm("kick")).problem ?? ""), 7000)
      box.out.delete("kick")
      await deck.ask("signIn", "kick")
      await until("limpar o aviso", async () => (await farm("kick")).problem === null, 7000)
    })
    await deck.quit()
    await check("login que expirou com o app fechado avisa ao abrir", async () => {
      deck = await launch(game, deck.data)
      await until("entrar", async () => (await farm()).signed)
      await deck.app.evaluate(async ({ session }) => { const own = session.fromPartition("persist:live-twitch"); await own.cookies.remove(process.env.DECK_GAME_URL + "twitch/", "auth-token"); await own.cookies.flushStore() })
      // Simula o que fica guardado quando o app fecha antes de perceber.
      await until("perceber", async () => !(await farm()).signed)
      await deck.quit()
      const file = path.join(deck.data, "lives.json")
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), signed: { twitch: true, kick: true } }))
      deck = await launch(game, deck.data)
      await until("o aviso", async () => /expirou/.test((await farm()).problem ?? ""), 4000)
      await deck.quit()
    })
    await game.stop()
    assert.deepEqual(failed, [])
  },

  async hoje() {
    const game = await fakeGame()
    const { box } = game
    box.live.add("twitch:bia")
    const deck = await launch(game)
    const { ui } = deck
    const ana = await deck.add("Ana")
    await deck.add("Bia")
    await deck.ask("addChannel", "twitch", "bia")
    await deck.ask("signIn", "twitch")
    await ui.getByRole("button", { name: "Dashboard", exact: true }).click()
    assert.equal(await ui.getByRole("button", { name: "Contas lado a lado" }).count(), 0)
    await ui.getByRole("heading", { level: 1, name: /^Tudo rodando desde/ }).waitFor()
    await ui.getByText("Nenhuma conta caiu hoje.").waitFor()
    await until("a imagem das duas contas", () => ui.evaluate(() => document.querySelectorAll(".card .pic img").length === 2))
    assert.equal((await deck.views()).filter((one) => one.visible).length, 0, "nenhuma página por cima")
    const card = (name, at = ui) => at.locator(".card").filter({ has: at.getByText(name, { exact: true }) })
    await card("Ana").filter({ hasText: /Rodando há (menos de )?\d+ min/ }).waitFor()
    await until("as barras do dia", () => ui.evaluate(() => document.querySelectorAll(".strip-day i:not(.fall)").length >= 2))
    // O farm do dia: pontos, baús e o canal que está rendendo. Um baú não enche a lista de acontecimentos.
    const site = ui.getByRole("group", { name: "Twitch", exact: true })
    await site.filter({ hasText: /\d+ pontos/ }).filter({ hasText: /1 baú/ }).waitFor()
    await site.locator("li").filter({ hasText: /^B?bia.*agora/i }).waitFor()
    assert.equal(await ui.locator(".event").filter({ hasText: "Baú" }).count(), 0)

    // Uma conta cai e volta: a frase, a faixa e a lista contam a mesma história.
    await deck.app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((one) => /^http:..127.0.0.1:\d+.$/.test(one.getURL())).sort((a, b) => a.id - b.id)[0].forcefullyCrashRenderer())
    await ui.getByText(/^Ana caiu às .+ e voltou em \d segundos?\./).waitFor()
    assert.equal(await card("Ana").locator(".fall").count(), 1)
    await card("Ana").filter({ hasText: "1 queda" }).waitFor()
    await ui.locator(".event").filter({ hasText: /Ana fechou sozinha e voltou/ }).waitFor()

    // Fechar no meio de uma queda encerra a queda.
    const bia = (await deck.state()).accounts[1].id
    box.down = true
    game.server.broken = true
    await deck.ask("reload", bia)
    await ui.locator(".event").filter({ hasText: /Bia encontrou o site do jogo fora do ar e ainda não voltou/ }).waitFor()
    await deck.pick("Bia", "Fechar")
    await ui.locator(".event").filter({ hasText: /Bia encontrou o site do jogo fora do ar e foi fechada antes de voltar/ }).waitFor()
    box.down = false
    game.server.broken = false
    await ui.getByRole("heading", { level: 1, name: "1 de 2 contas rodando" }).waitFor()

    // O botão do resumo leva à tela Farm.
    await ui.getByRole("button", { name: "Abrir o Farm" }).click()
    await ui.getByRole("heading", { level: 1, name: "Farm" }).waitFor()
    await ui.getByRole("button", { name: "Dashboard", exact: true }).click()

    // Clicar no cartão abre a conta. O Dashboard volta com o histórico ao reabrir o app.
    await ui.getByRole("button", { name: /^Abrir Ana/ }).click()
    await until("a conta na tela", async () => (await deck.views()).some((one) => one.visible))
    await deck.quit()
    const file = path.join(deck.data, "historico.json")
    const saved = JSON.parse(readFileSync(file, "utf8"))
    const before = Date.now() - 86_400_000
    saved.spans.push({ lane: `account:${ana.id}`, label: "", from: before - 60_000, to: before })
    writeFileSync(file, JSON.stringify(saved))
    const again = await launch(game, deck.data)
    await again.ui.locator(".event").filter({ hasText: /Ana fechou sozinha/ }).waitFor()
    // As contas nunca apareceram desde que o app abriu, e mesmo assim têm foto.
    await until("as imagens sem nunca mostrar", async () => (await again.state()).accounts.filter((one) => one.open).every((one) => one.photo))
    assert.ok(!readdirSync(path.join(deck.data, "registros")).some((name) => readFileSync(path.join(deck.data, "registros", name), "utf8").includes("a foto não saiu")))
    // Remover a conta tira também o cartão e os acontecimentos dela.
    await card("Bia", again.ui).waitFor()
    await again.pick("Bia", "Remover")
    await again.reply("Remover")
    await until("o cartão sumir", () => again.ui.evaluate(() => ![...document.querySelectorAll(".card, .event")].some((one) => one.textContent.includes("Bia"))))
    await again.ui.getByRole("button", { name: "Dia anterior" }).click()
    await again.ui.getByRole("heading", { level: 1, name: "1 minuto de jogo" }).waitFor()
    assert.equal(await again.ui.locator(".card .pic").count(), 0)
    await card("Ana", again.ui).filter({ hasText: "1 min no dia" }).waitFor()
    assert.equal(await again.ui.getByRole("button", { name: "Dia anterior" }).isDisabled(), true)
    assert.deepEqual([...deck.errors, ...again.errors], [])
    await again.quit()
    await game.stop()
  },

  async atualizar() {
    const game = await fakeGame()
    const body = Buffer.alloc(3_000_000, "isto não é um programa ")
    const release = { version: "9.9.9", notes: ["A primeira novidade.", "A segunda novidade, com um texto um pouco mais comprido para ocupar a linha."], file: "zugso-deck-9.9.9.exe", size: body.length, sha256: createHash("sha256").update(body).digest("hex") }
    let hold
    let published = false
    const server = http.createServer((ask, answer) => {
      if (ask.url.endsWith("versao.json")) return answer.end(JSON.stringify(published ? release : { ...release, version: "0.0.1" }))
      answer.write(body.subarray(0, 1_300_000))
      hold = () => answer.end(body.subarray(1_300_000))
    })
    await new Promise((done) => server.listen(0, "127.0.0.1", done))
    process.env.DECK_UPDATE_URL = `http://127.0.0.1:${server.address().port}`
    let deck = await launch(game)
    const step = async () => (await deck.state()).update.step
    await deck.add("Ana")
    const button = deck.ui.getByRole("button", { name: "Atualizar para 9.9.9" })
    await until("a primeira busca", async () => (await step()) === "current")
    assert.equal(await button.count(), 0)
    // Sai uma versão nova com o app aberto: o botão aparece na lateral sozinho, sem ninguém procurar.
    published = true
    await button.waitFor()
    await deck.ui.getByRole("button", { name: "Ajustes" }).click()
    await deck.ui.getByText("A versão 9.9.9 está disponível").waitFor()
    await shoot(deck, "atualizar-ajustes")

    // Desistir no meio, e começar de novo.
    await button.click()
    const row = deck.ui.locator(".update")
    await row.filter({ hasText: "Baixando, 43%" }).waitFor()
    await shoot(deck, "atualizar-baixando")
    await row.click()
    await until("desistir", async () => (await step()) === "available")
    await button.click()
    await row.filter({ hasText: "Baixando, 43%" }).waitFor()
    // O arquivo confere, mas não abre: as contas voltam e dá para tentar de novo.
    hold()
    await until("falhar", async () => (await step()) === "failed")
    await until("a conta voltar", async () => (await deck.state()).accounts[0].status === "open")
    await deck.ui.getByText("A atualização não foi instalada.").waitFor()
    await deck.quit()

    // Depois de atualizar, as novidades aparecem uma vez no Dashboard.
    const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
    writeFileSync(path.join(deck.data, "atualizacao", "instalando.json"), JSON.stringify({ ...release, version }))
    deck = await launch(game, deck.data)
    await deck.ui.getByRole("heading", { name: `Novidades da versão ${version}` }).waitFor()
    await until("a imagem da conta", () => deck.ui.evaluate(() => document.querySelectorAll(".card .pic img").length === 1))
    await shoot(deck, "novidades")
    await deck.ui.getByRole("button", { name: "Entendi" }).click()
    await until("sumir", async () => (await deck.state()).update.updated === undefined)
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    server.closeAllConnections()
    await game.stop()
  },

  async imagenshoje() {
    const game = await fakeGame()
    const { box } = game
    for (const one of ["twitch:bia", "twitch:lia", "kick:eva"]) box.live.add(one)
    let deck = await launch(game)
    const ids = []
    for (const name of ["Principal", "Segunda", "Farm", "Reserva"]) ids.push((await deck.add(name)).id)
    for (const [platform, ...names] of [["twitch", "lia", "bia"], ["kick", "eva"]]) {
      for (const name of names) await deck.ask("addChannel", platform, name)
      await deck.ask("signIn", platform)
    }
    await until("os logins", async () => { const { lives } = await deck.state(); return lives.twitch.signed && lives.kick.signed })
    await deck.quit()
    // Um dia cheio, para ver a tela como ela fica no uso.
    const now = Date.now(), day = new Date().setHours(0, 0, 0, 0), part = (x) => Math.round(day + (now - day) * x)
    const spans = ids.flatMap((id, i) => [{ lane: `account:${id}`, label: "", from: part(0.1), to: part(0.3) }, { lane: `account:${id}`, label: "", from: part(0.42 + i * 0.01), to: now - 20_000 }])
    spans.push({ lane: "twitch", label: "lia", from: part(0.45), to: now - 20_000 }, { lane: "twitch", label: "bia", from: part(0.6), to: now - 20_000 }, { lane: "kick", label: "canal_de_exemplo", from: part(0.43), to: part(0.8) }, { lane: "kick", label: "eva", from: part(0.81), to: now - 20_000 })
    const last = day - 86_400_000, past = (hour) => last + hour * 3_600_000
    for (const [i, id] of ids.entries()) spans.push({ lane: `account:${id}`, label: "", from: past(8 + i), to: past(22) })
    spans.push({ lane: "twitch", label: "lia", from: past(10), to: past(13) })
    spans.sort((a, b) => a.from - b.from)
    const events = [{ at: past(15), lane: `account:${ids[2]}`, kind: "fall", who: "Farm", why: "site", back: past(15.4) }, { at: part(0.42), lane: "app", kind: "app", who: "4" }, ...[0.47, 0.52, 0.58, 0.63, 0.7, 0.78, 0.86, 0.94].map((x, i) => ({ at: part(x), lane: "twitch", kind: "chest", who: i < 5 ? "lia" : "bia" })), { at: part(0.66), lane: `account:${ids[1]}`, kind: "fall", who: "Segunda", why: "offline", back: part(0.66) + 12_000 }, { at: part(0.8), lane: "kick", kind: "end", who: "canal_de_exemplo" }, { at: part(0.81), lane: "kick", kind: "live", who: "eva" }].sort((a, b) => a.at - b.at)
    writeFileSync(path.join(deck.data, "historico.json"), JSON.stringify({ spans, events, names: Object.fromEntries(ids.map((id, i) => [`account:${id}`, ["Principal", "Segunda", "Farm", "Reserva"][i]])) }))
    deck = await launch(game, deck.data)
    const size = (width, height) => deck.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
    await size(1280, 860)
    await until("as imagens", () => deck.ui.evaluate(() => document.querySelectorAll(".card .pic img").length === 4))
    await wait(1500)
    await shoot(deck, "hoje")
    await size(1902, 1009)
    await shoot(deck, "hoje-larga")
    await deck.ui.getByRole("button", { name: "Dia anterior" }).click()
    await shoot(deck, "hoje-ontem")
    await deck.ui.getByRole("button", { name: "Próximo dia" }).click()
    await size(960, 600)
    await deck.ask("settings", { compact: true })
    await shoot(deck, "hoje-pequena")
    await deck.ask("settings", { compact: false })
    await size(1280, 860)
    await deck.ui.getByRole("button", { name: /^Principal,/ }).click()
    await deck.ask("layout", 4)
    await shoot(deck, "contas")
    await deck.ui.getByRole("button", { name: "Opções de Segunda na grade" }).click()
    await (await deck.layer()).getByRole("menu").waitFor()
    await shoot(deck, "menu")
    await (await deck.layer()).getByRole("menuitem", { name: "Remover" }).click()
    await (await deck.layer()).getByRole("alertdialog").waitFor()
    await shoot(deck, "pergunta")
    await deck.reply("Cancelar")
    await deck.farm("Kick")
    await shoot(deck, "kick")
    await deck.ui.getByRole("button", { name: "Ajustes" }).click()
    await shoot(deck, "ajustes")
    await deck.quit()
    await game.stop()
  },

  async imagenslives() {
    const game = await fakeGame()
    const { box } = game
    for (const one of ["twitch:lia", "twitch:bia", "twitch:canal_de_exemplo", "kick:eva"]) box.live.add(one)
    box.start = 12340
    const deck = await launch(game)
    const { ui } = deck
    const size = (width, height) => deck.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
    await size(1280, 800)
    await deck.add("Principal")
    await deck.farm("Twitch")
    await shoot(deck, "lives-vazia")
    for (const name of ["lia", "canal_de_nome_bem_comprido", "bia", "canal_de_exemplo"]) await deck.ask("addChannel", "twitch", name)
    await deck.ask("signIn", "twitch")
    await until("assistir", async () => (await deck.state()).lives.twitch.channels.filter((one) => one.watching && one.height === 160).length === 2)
    await wait(2500)
    await shoot(deck, "lives")
    await size(960, 600)
    await shoot(deck, "lives-pequena")
    await size(1280, 800)
    await deck.ask("farm", false)
    await shoot(deck, "lives-pausada")
    await deck.ask("farm", true)
    await ui.getByRole("button", { name: /^Abrir canal/ }).first().click()
    await shoot(deck, "lives-canal")
    await deck.quit()

    // A Kick com um mês de farm e os canais que dão bônus.
    const names = ["axt", "rakin", "cogu", "mecmeno", "biscoitao", "tftoddy", "ookina8", "matta", "daniels", "brtt"]
    for (const name of names) box.official.add(name)
    for (const name of ["axt", "rakin", "cogu"]) box.live.add(`kick:${name}`)
    box.start = 120
    const days = {}
    for (let back = 0; back < 88; back++) {
      if (back % 11 === 6 || back > 70) continue
      const at = new Date(Date.now() - back * 86_400_000).toLocaleDateString("sv-SE")
      days[at] = { kick: Object.fromEntries(names.slice(0, 5).map((name, i) => [name, { points: Math.round((Math.abs(Math.sin(back * 1.7 + i)) * 900 + 150) / 10) * 10, chests: 0, watched: 3_600_000 * (5 - i) }])) }
    }
    writeFileSync(path.join(deck.data, "totais.json"), JSON.stringify({ days }))
    writeFileSync(path.join(deck.data, "lives.json"), JSON.stringify({ paused: false, signed: { twitch: true, kick: false }, exchange: { on: true, kind: "xp", keep: 0, hours: 10 }, twitch: [], kick: names.map((name, i) => ({ name, points: [520, 20, 1340, 60, 150, 70, 0, 2210, 90, 380][i], readAt: Date.now() - 3_600_000 })) }))
    const kick = await launch(game, deck.data)
    await kick.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 900))
    const side = await kick.farm("Kick")
    await kick.ask("signIn", "kick")
    await until("assistir na Kick", async () => (await kick.state()).lives.kick.channels.filter((one) => one.watching && one.height === 160).length === 2)
    await wait(2500)
    await shoot(kick, "kick-nova")
    await kick.fold(side, "Pontos")
    await side.getByRole("button", { name: "90 dias" }).click()
    await side.locator(".slot").nth(60).hover()
    await shoot(kick, "kick-90")
    await kick.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(960, 600))
    await kick.ui.locator("#farm-kick").scrollIntoViewIfNeeded()
    await shoot(kick, "kick-pequena")
    await kick.quit()
    await game.stop()
  },

  /** As imagens do README, com canais inventados. */
  async imagensreadme() {
    const game = await fakeGame()
    const names = ["Ana Joga", "Bia Live", "Caio TV", "Duda Play", "Eva Shiny", "Fabi Treina", "Gabi Captura", "Nina Farm"].map((title) => ({ title, name: title.toLowerCase().replace(" ", "_") }))
    for (const { name } of names.slice(0, 3)) game.box.live.add(`kick:${name}`)
    game.box.live.add("twitch:lia_ao_vivo")
    game.box.start = 1240
    const data = mkdtempSync(path.join(os.tmpdir(), "deck-e2e-"))
    const days = {}
    for (let back = 1; back < 40; back++) days[new Date(Date.now() - back * 86_400_000).toLocaleDateString("sv-SE")] = { kick: Object.fromEntries(names.slice(0, 4).map(({ name }, i) => [name, { points: Math.round((Math.abs(Math.sin(back * 1.3 + i)) * 700 + 200) / 10) * 10, chests: 0, watched: 3_600_000 * (4 - i) }])) }
    writeFileSync(path.join(data, "totais.json"), JSON.stringify({ days }))
    const list = (all) => all.map(({ name, title }) => ({ name, title, own: false, on: true, points: 300 + name.length * 130, readAt: Date.now() }))
    const lia = [{ name: "lia_ao_vivo", title: "Lia ao Vivo" }, { name: "otto", title: "Otto" }]
    writeFileSync(path.join(data, "lives.json"), JSON.stringify({ paused: false, partners: { twitch: list(lia), kick: list(names) }, twitch: list(lia), kick: list(names) }))
    const deck = await launch(game, data)
    await deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 860))
    for (const name of ["Principal", "Segunda", "Reserva"]) await deck.add(name)
    for (const platform of ["twitch", "kick"]) await deck.ask("signIn", platform)
    await until("assistir", async () => (await deck.state()).lives.kick.channels.filter((one) => one.watching && one.height === 160).length === 2)
    await until("fechar os logins", () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1))
    await deck.farm("Kick")
    await wait(2500)
    await shoot(deck, "lives")
    await deck.ui.getByRole("button", { name: "Ajustes" }).click()
    await shoot(deck, "ajustes")
    await deck.quit()
    await game.stop()
  },

  /** As medidas que valem para todas as telas: o mesmo começo, o mesmo fim, e os controles na mesma linha e altura. */
  async alinhamento() {
    const game = await fakeGame()
    mercadoDeMentira(game)
    for (const one of ["ana", "bia", "caio"]) for (const site of ["twitch", "kick"]) game.box.live.add(`${site}:${one}`)
    const deck = await launch(game)
    const { ui } = deck
    const size = (w, h) => deck.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h])
    for (const name of ["Ana", "Bia"]) await deck.add(name)
    for (const site of ["twitch", "kick"]) {
      await deck.ask("addChannel", site, "ana bia caio dora")
      await deck.ask("signIn", site)
    }
    await until("farmar", async () => { const { lives } = await deck.state(); return lives.twitch.now.length + lives.kick.now.length === 4 })
    await until("fechar os logins", () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1))
    const problems = []
    const measure = (where) => ui.evaluate((where) => {
      const bad = [], box = (one) => one.getBoundingClientRect(), all = (what, root = document) => [...root.querySelectorAll(what)].filter((one) => box(one).width > 0)
      const same = (what, values) => new Set(values.map((one) => Math.round(one))).size > 1 && bad.push(`${where}: ${what} em ${[...new Set(values.map((one) => Math.round(one)))].join(", ")}`)
      const page = document.querySelector(".page"), title = box(page.querySelector("h1"))
      // Nada passa da tela para o lado, e nenhum texto de botão fica cortado.
      if (page.scrollWidth > page.clientWidth) bad.push(`${where}: a tela rola para o lado`)
      for (const one of all("button", page)) if (one.scrollWidth > one.clientWidth + 1 && !one.querySelector(".name") && !one.matches(".name, .card")) bad.push(`${where}: texto cortado em "${one.textContent}"`)
      for (const one of all(".card .name, .line .text, .note-text, .page-head p", page)) if (one.scrollWidth > one.clientWidth + 1) bad.push(`${where}: "${one.textContent}" não cabe`)
      // Botões e campos têm uma altura só.
      same("altura dos botões", all(".page button:not(.fold, .card, .face, .sizes button), .page input:not([type=checkbox])").map((one) => box(one).height))
      // O conteúdo começa na linha do título.
      same("começo das partes", all(".page > div > *").map((one) => box(one).left))
      same("fim das partes", all(".page > div > *").map((one) => box(one).right))
      // Dentro de um painel, cada coluna das listas fica no mesmo lugar, e a última termina junto com o cabeçalho.
      for (const panel of all(".panel")) {
        const rows = all(".lives-now li", panel)
        if (rows.length) for (let i = 0; i < rows[0].children.length; i++) { const column = rows.map((row) => row.children[i]).filter((one) => box(one).width > 0); same(`coluna ${i + 1} da lista`, column.map((one) => (i === 0 ? box(one).left + box(one).width / 2 : box(one)[i === 4 || i === 3 ? "right" : "left"]))) }
        same("fim das linhas", all(".line, .fold, .lives-now li, .site-days, .event", panel).filter((one) => !one.closest(".site-day")).map((one) => box(one).right))
      }
      return { bad, top: Math.round(title.top + page.scrollTop), left: Math.round(title.left) }
    }, where)
    for (const [w, h] of [[1902, 1009], [1360, 860], [1100, 700], [960, 600]]) {
      await size(w, h)
      await wait(250)
      const heads = []
      const look = async (where) => { const { bad, ...head } = await measure(`${where} em ${w}`); problems.push(...bad); heads.push(JSON.stringify(head)) }
      await ui.getByRole("button", { name: "Dashboard", exact: true }).click()
      await ui.locator(".card").first().waitFor()
      await look("Dashboard")
      const site = await deck.farm("Kick")
      await look("Farm")
      for (const one of ["Pontos", "Fora do ar", "Adicionar canal"]) await deck.fold(site, one)
      await look("Farm aberto")
      await ui.getByRole("button", { name: "Precificar", exact: true }).click()
      await ui.getByLabel("Ficha do jogo", { exact: true }).fill(FICHA_CHARIZARD)
      await ui.locator(".prec-total b").waitFor()
      await look("Precificar Shiny")
      await ui.getByLabel("Espécie", { exact: true }).fill("Pikachu")
      if (await ui.getByRole("checkbox", { name: /^Shiny/ }).isChecked()) await ui.getByRole("checkbox", { name: /^Shiny/ }).uncheck()
      await ui.getByLabel("Nível", { exact: true }).fill("60")
      await ui.getByLabel("Nota do Pokémon", { exact: true }).fill("5")
      await ui.getByRole("heading", { name: "Pikachu", exact: true }).waitFor()
      await ui.locator(".prec-moedas .prec-cartao").first().waitFor()
      await look("Precificar Mercado")
      await ui.getByRole("button", { name: "Ajustes" }).click()
      for (const tab of ["Contas", "Farm", "Computador", "Avisos", "Atalhos", "O app"]) {
        await ui.getByRole("tab", { name: tab }).click()
        await look(`Ajustes, ${tab}`)
      }
      if (new Set(heads).size > 1) problems.push(`títulos em lugares diferentes em ${w}: ${[...new Set(heads)].join(" ")}`)
      // Na lateral: sinais, nomes e valores nas mesmas colunas.
      const side = await ui.evaluate(() => { const set = (what, side) => [...new Set([...document.querySelectorAll(what)].map((one) => Math.round(one.getBoundingClientRect()[side])))]; return { sinais: set(".side .lead", "left"), nomes: set(".side .row .name", "left"), valores: set(".side .row .size", "right"), linhas: set(".side .row", "height") } })
      for (const [what, values] of Object.entries(side)) if (values.length !== 1) problems.push(`lateral em ${w}: ${what} em ${values}`)
    }
    assert.deepEqual(problems, [])
    assert.deepEqual(deck.errors, [])
    await deck.quit()
    await game.stop()
  },

  /** Todas as telas e estados, para revisar o visual de uma vez. */
  async imagenstelas() {
    const game = await fakeGame()
    const titles = ["Ana Joga", "Bia Live", "Caio TV", "Duda Play", "Eva Shiny", "Fabi Treina", "Gabi Captura", "Nina Farm", "Otto Gamer", "Rita Streams"]
    const names = titles.map((title) => ({ title, name: title.toLowerCase().replace(" ", "_") }))
    for (const { name } of names) game.box.official.add(name)
    for (const site of ["twitch", "kick"]) for (const { name } of names.slice(0, 5)) game.box.live.add(`${site}:${name}`)
    game.box.start = 90
    mercadoDeMentira(game)
    const data = mkdtempSync(path.join(os.tmpdir(), "deck-e2e-"))
    const days = {}
    for (let back = 0; back < 40; back++) days[new Date(Date.now() - back * 86_400_000).toLocaleDateString("sv-SE")] = Object.fromEntries(["twitch", "kick"].map((site, k) => [site, Object.fromEntries(names.slice(0, 4).map(({ name }, i) => [name, { points: Math.round((Math.abs(Math.sin(back * 1.3 + i + k)) * 700 + 200) / 10) * 10, chests: k ? 0 : 2, watched: 3_600_000 * (4 - i) }]))]))
    writeFileSync(path.join(data, "totais.json"), JSON.stringify({ days }))
    const list = names.map(({ name, title }) => ({ name, title, own: false, on: true, points: 100 + name.length * 130, readAt: Date.now() }))
    writeFileSync(path.join(data, "lives.json"), JSON.stringify({ paused: false, partners: { twitch: list, kick: list }, twitch: list, kick: list }))
    mkdirSync(path.join(data, "atualizacao"), { recursive: true })
    const deck = await launch(game, data)
    const { ui } = deck
    const size = (w, h) => deck.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h])
    await size(1902, 1009)
    await shoot(deck, "00-boas-vindas")
    await deck.farm("Kick")
    await shoot(deck, "01-farm-sem-conta")
    const ids = []
    for (const name of ["Principal", "Segunda", "Reserva"]) ids.push((await deck.add(name)).id)
    for (const site of ["twitch", "kick"]) await deck.ask("signIn", site)
    await until("assistir", async () => { const { lives } = await deck.state(); return [lives.twitch, lives.kick].every((one) => one.channels.filter((one) => one.watching && one.height === 160).length === 2) })
    await until("fechar os logins", () => deck.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1))
    await wait(3000)
    for (const [w, h, tag] of [[1902, 1009, "g"], [1180, 760, "m"], [960, 600, "p"]]) {
      await size(w, h)
      await ui.getByRole("button", { name: "Dashboard", exact: true }).click()
      await shoot(deck, `${tag}-10-dashboard`)
      const site = await deck.farm("Kick")
      await shoot(deck, `${tag}-20-farm`)
      for (const one of ["Pontos", "Fora do ar", "Adicionar canal"]) await deck.fold(site, one)
      await shoot(deck, `${tag}-21-farm-aberto`)
      await ui.getByRole("button", { name: "Precificar", exact: true }).click()
      await ui.getByLabel("Ficha do jogo", { exact: true }).fill(FICHA_CHARIZARD)
      await ui.getByText(/^Lido: Charizard ✨/).waitFor()
      await ui.locator(".prec-total b").waitFor()
      await shoot(deck, `${tag}-25-precificar-shiny`)
      await ui.getByLabel("Espécie", { exact: true }).fill("Pikachu")
      if (await ui.getByRole("checkbox", { name: /^Shiny/ }).isChecked()) await ui.getByRole("checkbox", { name: /^Shiny/ }).uncheck()
      await ui.getByLabel("Nível", { exact: true }).fill("60")
      await ui.getByLabel("Nota do Pokémon", { exact: true }).fill("5")
      await ui.getByRole("heading", { name: "Pikachu", exact: true }).waitFor()
      await ui.locator(".prec-moedas .prec-cartao").first().waitFor()
      await shoot(deck, `${tag}-26-precificar-mercado`)
      await ui.getByRole("button", { name: "Ajustes" }).click()
      for (const tab of ["Contas", "Farm", "Computador", "Avisos", "Atalhos", "O app"]) {
        await ui.getByRole("tab", { name: tab }).click()
        await shoot(deck, `${tag}-30-ajustes-${tab.replace(" ", "-")}`)
      }
      await ui.getByRole("button", { name: /^Principal,/ }).click()
      await deck.ask("layout", 4)
      await shoot(deck, `${tag}-40-contas`)
    }
    await size(1344, 821)
    await ui.getByRole("button", { name: "Opções de Segunda na grade" }).click()
    await (await deck.layer()).getByRole("menu").waitFor()
    await shoot(deck, "50-menu")
    await (await deck.layer()).getByRole("menuitem", { name: "Remover" }).click()
    await shoot(deck, "51-pergunta")
    await deck.reply("Cancelar")
    await deck.ask("open", ids[1])
    await deck.pick("Segunda", "Fechar")
    await deck.ask("farm", false)
    await shoot(deck, "52-conta-fechada")
    await deck.farm("Kick")
    await shoot(deck, "53-farm-desligado")
    await deck.ask("settings", { compact: true })
    await shoot(deck, "54-recolhida")
    await deck.quit()
    await game.stop()
  },

  async imagens() {
    const game = await fakeGame()
    const deck = await launch(game)
    const size = (width, height) => deck.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
    await size(1280, 800)
    await shoot(deck, "vazio")
    await deck.add("Principal")
    await shoot(deck, "uma")
    await deck.ask("layout", 2)
    await deck.add("Farm de shiny")
    await shoot(deck, "duas")
    await deck.ask("layout", 4)
    await deck.add("Reserva")
    await shoot(deck, "tres-de-quatro")
    const last = await deck.add("Conta com um nome bem comprido mesmo")
    await deck.ask("freeze", last.id, true)
    await until("foto", async () => (await deck.state()).accounts[3].photo)
    await shoot(deck, "quatro-congelada")
    await size(960, 600)
    await shoot(deck, "quatro-pequena")
    await deck.ask("settings", { compact: true })
    await shoot(deck, "recolhida")
    await deck.ask("settings", { compact: false })
    await deck.ask("layout", 1)
    await size(1280, 800)
    await shoot(deck, "fora-da-tela")
    await deck.ui.getByRole("button", { name: "Ajustes" }).click()
    await shoot(deck, "ajustes")
    await deck.ui.keyboard.press("Escape")
    await game.stop()
    await deck.ask("layout", 2)
    for (const one of (await deck.state()).accounts) await deck.ask("reload", one.id)
    await deck.ui.getByText("Não foi possível abrir o jogo").first().waitFor()
    await shoot(deck, "erro")
    await deck.quit()
  },
}

/** A janela inteira, com as páginas por cima da interface. */
async function shoot(deck, name) {
  const folder = shots ?? path.join(os.tmpdir(), "deck-imagens")
  mkdirSync(folder, { recursive: true })
  await wait(700)
  const png = await until("a janela para a imagem", () => deck.app.evaluate(async ({ BrowserWindow, desktopCapturer }) => {
    const at = BrowserWindow.getAllWindows()[0]
    const [width, height] = at.getSize()
    const all = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width, height } })
    return all.find((one) => one.id === at.getMediaSourceId())?.thumbnail.toPNG().toString("base64")
  }))
  writeFileSync(path.join(folder, `${name}.png`), Buffer.from(png, "base64"))
}

const only = process.argv.slice(2)
if (only.length === 1) {
  await tests[only[0]]()
  process.exit(0)
}
const names = only.length ? only : Object.keys(tests).filter((name) => !name.startsWith("imagens") || shots)
const run = (name) => new Promise((done) => {
  const started = Date.now()
  let text = ""
  const child = spawn(process.execPath, [import.meta.filename, name], { env: process.env })
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => (text += part))
  const limit = setTimeout(() => {
    text += "\npassou de 60 segundos"
    // Fecha também o app que o cenário abriu.
    spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" })
  }, 60_000)
  child.on("exit", (code) => {
    clearTimeout(limit)
    console.log(`${code === 0 ? "ok    " : "FALHOU"} ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)${code === 0 ? "" : `\n${(text.match(/\[janela\].*/g) ?? []).join("\n")}\n${text.slice(-1800)}`}`)
    done(code === 0)
  })
})
// Um por vez e em baixa prioridade, para não pesar no computador. DECK_TOGETHER muda quantos.
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)
let good = true
await Promise.all(Array.from({ length: Number(process.env.DECK_TOGETHER) || 1 }, async () => {
  for (let name = names.shift(); name; name = names.shift()) good = (await run(name)) && good
}))
process.exit(good ? 0 : 1)
