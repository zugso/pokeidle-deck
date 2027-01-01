// Um jogo de mentira: cada conta ganha um cookie e avisa, uma vez por segundo, que continua rodando.
import { randomBytes } from "node:crypto"
import http from "node:http"
import { streams } from "./streams.mjs"

const HTML = `<!doctype html><title>Jogo</title><body style="margin:0;background:linear-gradient(160deg,#2c6e49,#4c956c 55%,#fefee3);color:#fff;font:600 28px sans-serif;padding:30px">
<img src="/lento.png" alt=""><p>Jogo de mentira</p><p id="n" style="font-size:72px;margin:0">0</p><a href="https://example.com" target="_blank">fora</a>
<script>let n=0,f=0;(function d(){f++;requestAnimationFrame(d)})();setInterval(()=>{document.getElementById("n").textContent=++n;fetch("/ping?n="+n+"&f="+f)},250)</script>`

export async function fakeGame(port = 0) {
  const players = new Map()
  const { box, handle } = streams()
  const server = http.createServer((ask, answer) => {
    const url = new URL(ask.url, "http://x")
    if (handle(url, ask, answer)) return
    const who = /quem=(\w+)/.exec(ask.headers.cookie ?? "")?.[1]
    if (url.pathname === "/ping") {
      if (who) players.set(who, { n: +url.searchParams.get("n"), frames: +url.searchParams.get("f"), at: Date.now() })
      return answer.end()
    }
    // Um recurso que nunca termina de carregar, como acontece em sites de verdade.
    if (url.pathname === "/lento.png") return
    if (server.broken) return answer.writeHead(503).end("fora do ar")
    const id = who ?? randomBytes(4).toString("hex")
    answer.writeHead(200, { "content-type": "text/html", "set-cookie": `quem=${id}; Max-Age=99999; Path=/` })
    answer.end(HTML)
  })
  await new Promise((done) => server.listen(port, "127.0.0.1", done))
  const at = server.address().port
  return { url: `http://127.0.0.1:${at}/`, port: at, players, server, box, stop: () => new Promise((done) => (server.close(done), server.closeAllConnections())) }
}
