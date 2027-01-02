// Twitch e Kick de mentira: as mesmas marcas que o app procura nas de verdade, com um vídeo que toca mesmo.
const VIDEO = (height) => `
const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: ${height} }), pen = canvas.getContext("2d");
setInterval(() => { pen.fillStyle = "hsl(" + (Date.now() / 20 % 360) + " 60% 40%)"; pen.fillRect(0, 0, 320, canvas.height) }, 40);
const video = document.querySelector("video"); video.muted = true; video.srcObject = canvas.captureStream(25); video.play();`

/** A janela de recompensas, como nos dois sites: uma lista com preço e nome, depois os detalhes e o botão final. O gasto fica guardado, como no site. */
const SHOP = (name, box, { per, intro, unit, alt }) => `
const chat = document.createElement("div"); chat.innerHTML = '<button>fulano</button> resgatou <b>Bônus +15% XP PokeIdle</b> ${per}'; document.body.append(chat);
const shop = document.createElement("div"); document.body.append(shop);
const packs = [["+10% XP no LoL Idle", ${per}], ["Bônus +15% XP PokeIdle (3h)", ${per * 3}], ["Bônus +15% XP PokeIdle", ${per}], ["Bônus de +15% Capture Boost", 500]];
const shelf = () => { shop.innerHTML = packs.map(([title, cost]) => '<div><div><button>' + cost.toLocaleString("pt-BR") + '</button></div><p>' + (${alt} ? '<img alt="' + title + '" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' : title) + '</p></div>').join("") + "<button>Fechar</button>"; [...shop.querySelectorAll("div > div > button")].forEach((one, i) => one.onclick = () => detail(...packs[i])) };
const detail = (title, cost) => setTimeout(() => { shop.innerHTML = '<button>&lt;</button><h3>' + title + '</h3><button ' + (points < cost ? "disabled" : "") + '>' + (points < cost ? "${unit} necessário" : "Resgatar") + '</button>'; shop.querySelector("h3 + button").onclick = () => { fetch("/${name.site}/resgate?c=${name.channel}&t=" + encodeURIComponent(title)); if (${!box.stuck.has(name.channel)}) points -= cost; localStorage["p${name.channel}"] = points } }, 200);
const openShop = () => { if (shop.innerHTML) return shop.innerHTML = ""; if (${intro} && !localStorage.intro) { shop.innerHTML = "<button>Comece agora mesmo!</button>"; shop.firstChild.onclick = () => { localStorage.intro = 1; shelf() } } else shelf() };`

const twitch = (name, box) => `<!doctype html><title>${name} - Twitch</title><body style="margin:0;background:#18181b;color:#fff;font:16px sans-serif;padding:20px"><h1>${name}</h1><video width="480" height="270" autoplay muted></video>
<div data-test-selector="community-points-summary"><div data-test-selector="bits-balance-string"><span>0</span></div><button id="open"><div data-test-selector="copo-balance-string"><span id="p"></span></div></button><span id="chest"></span></div>
<button data-a-target="player-settings-button">Engrenagem</button><div id="menu"></div>
<script>${VIDEO("+(localStorage.q || 720)")}
let points = +(localStorage["p${name}"] ?? ${box.start}); ${SHOP({ site: "twitch", channel: name }, box, { per: 300, intro: true, unit: "300 Saldo", alt: true })} document.getElementById("open").onclick = openShop; const draw = () => p.textContent = points > 9999 ? (points / 1000).toFixed(1).replace(".", ",") + " mil" : points; draw();
setInterval(() => { if (!video.paused && !window.stuck) { points += 10; draw() } }, 500);
const chest = () => { document.getElementById("chest").innerHTML = '<button aria-label="Resgatar Bônus"><i class="claimable-bonus__icon">baú</i></button>'; document.querySelector("#chest button").onclick = () => { document.getElementById("chest").innerHTML = ""; points += 50; draw() } }; setTimeout(chest, 900);
document.querySelector('[data-a-target="player-settings-button"]').onclick = () => { menu.innerHTML = menu.innerHTML ? "" : '<button data-a-target="player-settings-menu-item-quality">Qualidade</button>'; if (menu.firstChild) menu.firstChild.onclick = () => { menu.innerHTML = ["Automática", "720p", "160p"].map((q) => '<div data-a-target="player-settings-submenu-quality-option"><input type="radio" name="q" value="' + (parseInt(q) || 720) + '">' + q + '</div>').join(""); for (const one of menu.querySelectorAll("input")) one.onclick = () => { localStorage.q = one.value; canvas.height = +one.value } } }
</script>`

const kick = (name, box) => `<!doctype html><title>${name} - Kick</title><body style="margin:0;background:#0b0e0f;color:#fff;font:16px sans-serif;padding:20px"><h1>${name}</h1><video></video><video id="video-player" width="480" height="270" autoplay muted></video>
${box.out ? '<button data-testid="login">Entrar</button>' : ""}${box.noPoints || box.out ? "" : '<button data-testid="channel-points-button"><span data-testid="channel-points-value"></span></button>'}
<script>${VIDEO('+(sessionStorage.stream_quality || 720)').replace('querySelector("video")', 'querySelector("#video-player")')}
let points = +(localStorage["p${name}"] ?? ${box.start}); const value = document.querySelector('[data-testid="channel-points-value"]'); if (value) { ${SHOP({ site: "kick", channel: name }, box, { per: 200, intro: false, unit: "pontos", alt: false })} document.querySelector('[data-testid="channel-points-button"]').onclick = openShop; value.textContent = points; setInterval(() => { if (!video.paused) value.textContent = points += 10 }, 500) }</script>`

const login = (cookie) => `<!doctype html><title>Entrar</title><body style="background:#222;color:#fff;font:20px sans-serif;padding:40px">Entrando...<script>setTimeout(() => document.cookie = "${cookie}=x; path=/; max-age=99999", 400)</script>`

/** \`live\`: quem está ao vivo, como "twitch:ana". \`asked\`: pedidos que chegaram com o cookie de login onde não podiam. */
export function streams() {
  const box = { live: new Set(), noPoints: new Set(), human: new Set(), leaked: [], opened: [], start: 100, down: false, noApi: false, out: new Set(), official: new Set(), /** Canais em que o botão de resgatar não faz nada. */ stuck: new Set(), redeemed: [] }
  const handle = (url, ask, answer) => {
    const [, platform, ...rest] = url.pathname.split("/")
    if (platform !== "twitch" && platform !== "kick") return false
    const html = (text, code = 200) => answer.writeHead(code, { "content-type": "text/html; charset=utf-8" }).end(text)
    if (box.down) return ask.socket.destroy(), true
    const path = rest.join("/")
    if (/^(previas|404_preview|api)/.test(path) && /auth-token|session_token/.test(ask.headers.cookie ?? "")) box.leaked.push(path)
    if (path.startsWith("404_preview")) return answer.writeHead(200, { "content-type": "image/jpeg" }).end("x"), true
    if (path.startsWith("previas/")) {
      const name = path.slice(8).replace("-80x45.jpg", "")
      if (box.live.has(`twitch:${name}`)) answer.writeHead(200, { "content-type": "image/jpeg" }).end("x")
      else answer.writeHead(302, { location: "/twitch/404_preview-80x45.jpg" }).end()
      return true
    }
    if (path.startsWith("perfil/")) return html(`<meta property="og:title" content="${path[7].toUpperCase() + path.slice(8)} - Twitch"/>`), true
    if (path.endsWith("/rewards")) return answer.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: box.official.has(path.slice(16, -8)) ? [["Bônus +15% XP PokeIdle", 200], ["Bônus +15% XP PokeIdle (3h)", 600], ["Bônus de +15% Capture Boost", 500], ["Bônus de +15% Shiny Boost", 1000]].map(([title, cost]) => ({ id: title, title, cost, is_enabled: true, is_paused: false, is_user_input_required: false })) : [{ title: "Hidrate-se", cost: 50, is_enabled: true }] })), true
    if (path.startsWith("api/v2/channels/") && box.noApi) return answer.writeHead(403).end("não"), true
    if (path.startsWith("api/v2/channels/")) return answer.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ user: { username: path.slice(16).replace(/^./, (one) => one.toUpperCase()) }, livestream: box.live.has(`kick:${path.slice(16)}`) ? { id: 1 } : null })), true
    if (platform === "twitch" && path === "login") return html(login("auth-token")), true
    if (platform === "kick" && path === "") return html(login("session_token")), true
    if (path === "resgate") return box.redeemed.push(`${platform}:${url.searchParams.get("c")}:${url.searchParams.get("t")}`), answer.end(), true
    box.opened.push(`${platform}:${path}`)
    if (box.human.has(platform)) return html("<title>Just a moment...</title>Verificando", 403), true
    return html((platform === "twitch" ? twitch : kick)(path, { start: box.start, stuck: box.stuck, noPoints: box.noPoints.has(path), out: box.out.has(platform) })), true
  }
  return { box, handle }
}
