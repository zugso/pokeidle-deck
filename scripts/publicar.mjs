// Publica a versão atual para o botão Atualizar e marca o commit dela. Uso: npm run publish
// Antes: npm run package, e o que mudou em docs/versoes/<versão>.md, um item por linha com "- ".
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const REPO = "zugso/pokeidle-deck"
const root = path.resolve(import.meta.dirname, "..")
const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
const run = (program, ...args) => execFileSync(program, args, { cwd: root, encoding: "utf8" }).trim()
const stop = (message) => {
  console.error(message)
  process.exit(1)
}

const list = path.join(root, "docs", "versoes", `${version}.md`)
const notes = existsSync(list) ? [...readFileSync(list, "utf8").matchAll(/^- (.+)$/gm)].map(([, text]) => text.trim()) : []
if (!notes.length) stop(`Falta a lista do que mudou: ${list}`)
const installer = path.join(root, "dist", "versoes", `Zugso Deck Setup ${version}.exe`)
if (!existsSync(installer)) stop(`Falta o instalador: ${installer}`)
// O que as pessoas recebem precisa ser o que está guardado no GitHub.
run("git", "fetch", "-q", "origin")
if (run("git", "status", "--porcelain")) stop("Há mudanças sem commit.")
if (run("git", "rev-parse", "HEAD") !== run("git", "rev-parse", "origin/main")) stop("A versão precisa estar na main do GitHub.")
if (run("git", "ls-remote", "--tags", "origin", `v${version}`)) stop(`A v${version} já foi publicada. Mude a versão no package.json.`)

const folder = mkdtempSync(path.join(os.tmpdir(), "deck-publicar-"))
try {
  const file = `zugso-deck-${version}.exe`
  const data = readFileSync(installer)
  copyFileSync(installer, path.join(folder, file))
  writeFileSync(path.join(folder, "versao.json"), JSON.stringify({ version, notes, file, size: data.length, sha256: createHash("sha256").update(data).digest("hex") }, null, 2))
  // Como rascunho até os arquivos subirem: ninguém vê uma versão pela metade.
  run("gh", "release", "create", `v${version}`, path.join(folder, file), path.join(folder, "versao.json"), "--repo", REPO, "--title", `Zugso Deck ${version}`, "--notes-file", list, "--draft")
  run("gh", "release", "edit", `v${version}`, "--repo", REPO, "--draft=false", "--latest")
  // Só depois de publicar, para uma marca nunca apontar para algo que não saiu.
  run("git", "tag", `v${version}`)
  run("git", "push", "--quiet", "origin", `refs/tags/v${version}`)
  console.log(run("gh", "release", "view", `v${version}`, "--repo", REPO, "--json", "tagName,isDraft,url,assets", "-q", '.tagName + " publicada: " + ([.assets[].name] | join(", ")) + " " + .url'))
} finally {
  rmSync(folder, { recursive: true, force: true })
}
