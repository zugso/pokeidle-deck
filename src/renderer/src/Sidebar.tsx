import { type DragEvent, useState } from "react"
import type { AccountView, State, Usage } from "../../shared/types"
import type { Update } from "../../shared/updates"
import type { Naming, Page, Run } from "./App"
import logo from "./assets/logo.webp"
import { Face } from "./Face"
import { Icon } from "./Icon"
import { NameField } from "./Name"
import { below, describe, megabytes, points, TITLES } from "./words"

export type Shared = { state: State; usage: Usage; run: Run; naming: Naming; setNaming(naming: Naming): void; rename(id: string): (name: string | null) => void; add(): void; show(id: string): void }

/** Só aparece quando há uma versão nova. Um clique baixa e instala; durante o download, outro clique desiste. */
function UpdateRow({ update, run }: { update: Update; run: Run }) {
  const { step, next, progress } = update
  const text = step === "downloading" ? `Baixando, ${progress ?? 0}%` : step === "installing" ? "Instalando" : step === "failed" ? "Tentar atualizar de novo" : `Atualizar para ${next!.version}`
  return (
    <button
      className="row update"
      disabled={step === "installing"}
      title={step === "downloading" ? "Clique para desistir" : `Versão ${next!.version}. As contas fecham por cerca de um minuto e voltam sozinhas.`}
      onClick={() => void run(window.deck.update(step === "downloading" ? "cancel" : "install"))}
    >
      <span className="lead"><Icon name="update" /></span>
      <span className="wide">{text}</span>
      {step === "downloading" && <i className="filled" style={{ width: `${progress ?? 0}%` }} />}
    </button>
  )
}

/** Com a lateral aberta, só o sinal. Recolhida, a letra da conta. */
const Mark = ({ one }: { one: AccountView }) => (
  <span className="lead" aria-hidden="true">
    <span className="letter">{[...one.name][0]?.toUpperCase()}</span>
    <i className={`sign ${one.status}`} />
  </span>
)

export function Sidebar({ state, usage, run, naming, setNaming, rename, add, show, page, go, back }: Shared & { page: Page; go(page: Page): void; back(): void }) {
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const { lives, settings } = state
  /** Sem conta vinculada não há farm, mesmo que ele esteja ligado. */
  const farming = !lives.paused && (lives.twitch.signed || lives.kick.signed)
  const sites = ["twitch", "kick"] as const
  const farmed = sites.flatMap((platform) => lives[platform].now.flatMap((name) => lives[platform].channels.filter((one) => one.name === name).map((one) => ({ platform, one }))))
  const online = sites.reduce((sum, platform) => sum + lives[platform].channels.filter((one) => one.live).length, 0)
  const stuck = sites.some((platform) => lives[platform].problem)
  const shown = state.slots.slice(0, state.layout)
  const from = state.accounts.findIndex((one) => one.id === dragged)
  const stop = () => (setDragged(null), setOver(null))
  const drop = (event: DragEvent, to: number) => {
    event.preventDefault()
    if (dragged) void run(window.deck.place(dragged, to))
    stop()
  }

  return (
    <nav className="side" aria-label="Zugso Deck">
      <div className="brand">
        <img className="lead" src={logo} alt="" />
        <strong className="wide">Zugso Deck</strong>
      </div>
      <div className="scroll">
        <button className="row" aria-current={page === "today"} title="Dashboard" onClick={() => go("today")}>
          <span className="lead"><Icon name="dashboard" /></span>
          <span className="wide">Dashboard</span>
        </button>
        <button className="row" aria-current={page === "prices"} title="Preços dos Pokémon nas planilhas exportadas do jogo" onClick={() => go("prices")}>
          <span className="lead"><Icon name="tag" /></span>
          <span className="wide name">Preços</span>
          <span className="wide size">{state.prices.step === "empty" ? "Sem planilhas" : state.prices.step === "few" ? `${state.prices.sales}/${state.prices.enough}` : state.prices.step === "learning" ? "Calculando" : state.prices.step === "failed" ? "Sem cálculo" : `${state.prices.sales} vendas`}</span>
        </button>
        <button className="row" aria-current={page === "farm"} title={farming ? `Assistindo ${farmed.length} de ${online} streamers online` : "O farm está desligado"} onClick={() => go("farm")}>
          <span className="lead"><Icon name={farming ? "play" : "pause"} />{(stuck || farmed.length > 0) && <i className={`sign corner ${stuck ? "error" : "open"}`} />}</span>
          <span className="wide name">Farm</span>
          <span className="wide size">{stuck ? "Precisa de você" : farming ? `${online} online` : "Desligado"}</span>
        </button>

        <section>
        <h2 className="wide">Contas</h2>
        <ul>
          {state.accounts.map((one, index) => {
            const editing = naming?.at === "side" && naming.id === one.id && !settings.compact
            const mark = dragged && over === index && from !== index ? (from < index ? " after" : " before") : ""
            return (
              <li
                key={one.id}
                className={`${dragged === one.id ? "dragged" : ""}${mark}`}
                draggable={!editing}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move"
                  setDragged(one.id)
                }}
                onDragEnd={stop}
                onDragOver={(event) => {
                  if (!dragged) return
                  event.preventDefault()
                  setOver(index)
                }}
                onDrop={(event) => drop(event, index)}
              >
                {editing ? (
                  <div className="row account editing">
                    <Mark one={one} />
                    <NameField start={one.auto ? "" : one.name} done={rename(one.id)} />
                  </div>
                ) : (
                  <>
                    <button
                      className="row account"
                      aria-label={`${one.name}, ${describe(one)}`}
                      aria-current={page === "accounts" && shown[state.active] === one.id}
                      title={`${one.name}, ${describe(one).toLowerCase()}\nCtrl+${index + 1} mostra. Dois cliques renomeiam. Arraste para mudar a ordem.`}
                      onClick={() => show(one.id)}
                      onDoubleClick={() => !settings.compact && setNaming({ id: one.id, at: "side" })}
                      onContextMenu={(event) => void run(window.deck.menu(one.id, event.clientX, event.clientY))}
                    >
                      <Mark one={one} />
                      <span className="wide name">{one.name}</span>
                      <span className="wide size">{one.status === "open" ? megabytes(usage.accounts[one.id]) : describe(one)}</span>
                    </button>
                    <button className="more wide" aria-label={`Opções de ${one.name}`} title="Opções" onClick={(event) => void run(window.deck.menu(one.id, ...below(event.currentTarget)))}>
                      <Icon name="dots" />
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        {state.accounts.length < 4 && (
          <button className="row" title="Adicionar conta" onClick={add}>
            <span className="lead"><Icon name="plus" /></span>
            <span className="wide">Adicionar conta</span>
          </button>
        )}
        </section>

        {farmed.length > 0 && (
          <section>
            <h2 className="wide with-button">
              Assistindo agora
              <button className="bare" aria-label="Ocultar os canais" aria-pressed={settings.hideFarmed} title={settings.hideFarmed ? "Mostrar os canais" : "Ocultar os canais"} onClick={() => void run(window.deck.settings({ hideFarmed: !settings.hideFarmed }))}>
                <Icon name={settings.hideFarmed ? "hidden" : "eye"} />
              </button>
            </h2>
            <ul className="farmed" aria-label="Assistindo agora">
              {settings.hideFarmed && sites.filter((platform) => lives[platform].now.length > 0).map((platform) => {
                const many = lives[platform].now.length
                const gained = `+${points(lives[platform].today.points)}`
                return (
                  <li key={platform}>
                    <button className="row" title={`${many === 1 ? "1 live" : `${many} lives`} na ${TITLES[platform]}, ${gained} pontos hoje`} onClick={() => go("farm")}>
                      <span className="lead"><Icon name={platform} /></span>
                      <span className="wide name">{TITLES[platform]}</span>
                      <span className="wide size">{gained} hoje</span>
                    </button>
                  </li>
                )
              })}
              {!settings.hideFarmed && farmed.map(({ platform, one }) => (
                <li key={platform + one.name}>
                  <button className="row" title={`${one.watching ? "Assistindo" : "Abrindo"} ${one.title} na ${TITLES[platform]}`} onClick={() => go("farm")}>
                    <span className="lead"><Face one={one} little /></span>
                    <span className="wide name">{one.title}</span>
                    <span className="wide site-mark"><Icon name={platform} /></span>
                    <span className="wide size">{one.watching ? `+${points(one.gained)}` : "..."}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <footer>
        {state.update.next && <UpdateRow update={state.update} run={run} />}
        <button className="row" aria-current={page === "settings"} title="Ajustes" onClick={() => (page === "settings" ? back() : go("settings"))}>
          <span className="lead"><Icon name="gear" /></span>
          <span className="wide">Ajustes</span>
        </button>
        <button className="row" title={settings.compact ? "Abrir a lateral (Ctrl+B)" : "Recolher a lateral (Ctrl+B)"} onClick={() => void run(window.deck.settings({ compact: !settings.compact }))}>
          <span className="lead"><Icon name="side" /></span>
          <span className="wide">Recolher</span>
        </button>
      </footer>
    </nav>
  )
}
