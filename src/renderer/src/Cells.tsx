import { useEffect, useState } from "react"
import { grid, stage } from "../../shared/grid"
import type { AccountView } from "../../shared/types"
import type { Run } from "./App"
import logo from "./assets/logo.webp"
import { Icon } from "./Icon"
import { NameField } from "./Name"
import type { Shared } from "./Sidebar"
import { below, megabytes } from "./words"

export function useSize() {
  const [size, setSize] = useState({ width: innerWidth, height: innerHeight })
  useEffect(() => {
    const read = () => setSize({ width: innerWidth, height: innerHeight })
    addEventListener("resize", read)
    return () => removeEventListener("resize", read)
  }, [])
  return size
}

function Body({ one, run }: { one: AccountView; run: Run }) {
  if (one.status === "error") {
    return (
      <div className="note">
        <p>{one.error}</p>
        <small>O app continua tentando sozinho.</small>
        <button onClick={() => void run(window.deck.reload(one.id))}>Tentar agora</button>
      </div>
    )
  }
  if (one.status === "closed") {
    return (
      <div className="note">
        <p>Conta fechada</p>
        <small>O login continua salvo.</small>
        <button className="paper" onClick={() => void run(window.deck.open(one.id))}>Abrir</button>
      </div>
    )
  }
  if (one.status === "loading") return <div className="note loading"><p>Abrindo o jogo...</p></div>
  if (one.frozen) {
    return (
      <button className="photo" onClick={() => void run(window.deck.freeze(one.id, false))}>
        {one.photo && <img src={one.photo} alt="" />}
        <span>
          <Icon name="flake" />
          Congelada, com o jogo rodando. Clique para voltar.
        </span>
      </button>
    )
  }
  return <div className="note" />
}

/** A primeira tela de quem ainda não tem conta. */
export function Welcome({ add, compact }: { add(): void; compact: boolean }) {
  const { width, height } = useSize()
  const area = stage(width, height, compact)
  return (
    <main className="welcome" style={{ left: area.x, top: area.y, width: area.width, height: area.height }}>
      <img src={logo} alt="" />
      <h1>Suas contas do PokeIdle, lado a lado</h1>
      <p>Adicione uma conta e faça o login na página do jogo. O perfil recebe o seu nick, e o login fica salvo só neste computador.</p>
      <button className="paper" onClick={add}>Adicionar conta</button>
    </main>
  )
}

export function Cells({ state, usage, run, naming, setNaming, rename, add }: Shared) {
  const { width, height } = useSize()
  const area = stage(width, height, state.settings.compact)
  if (!state.accounts.length) return <Welcome add={add} compact={state.settings.compact} />
  return (
    <main>
      {grid(state.layout, area).map((cell, slot) => {
        const one = state.accounts.find(({ id }) => id === state.slots[slot])
        const style = { left: cell.x, top: cell.y, width: cell.width, height: cell.height }
        if (!one) {
          return state.accounts.length < 4 ? (
            <button key={slot} className="cell empty" style={style} onClick={() => (void run(window.deck.activate(slot)), add())}>
              <Icon name="plus" />
              Adicionar conta
            </button>
          ) : (
            <section key={slot} className="cell empty" style={style} />
          )
        }
        const editing = naming?.at === "cell" && naming.id === one.id
        return (
          <section key={slot} aria-label={one.name} className={slot === state.active && state.layout > 1 ? "cell active" : "cell"} style={style} onMouseDown={() => void run(window.deck.activate(slot))}>
            <header>
              <i className={`sign ${one.status}`} />
              {editing ? (
                <NameField start={one.auto ? "" : one.name} done={rename(one.id)} />
              ) : (
                <strong title="Dois cliques renomeiam" onDoubleClick={() => setNaming({ id: one.id, at: "cell" })}>{one.name}</strong>
              )}
              <span className="memory" title="Memória que esta conta usa agora">{megabytes(usage.accounts[one.id])}</span>
              <button aria-pressed={one.muted} title={one.muted ? "Ligar o som" : "Silenciar"} aria-label={one.muted ? "Ligar o som" : "Silenciar"} onClick={() => void run(window.deck.mute(one.id, !one.muted))}>
                <Icon name={one.muted ? "muted" : "sound"} />
              </button>
              <button disabled={!one.open} aria-pressed={one.frozen} title={one.frozen ? "Descongelar" : "Congelar"} aria-label={one.frozen ? "Descongelar" : "Congelar"} onClick={() => void run(window.deck.freeze(one.id, !one.frozen))}>
                <Icon name="flake" />
              </button>
              <button disabled={!one.open} title="Recarregar (F5)" aria-label="Recarregar" onClick={() => void run(window.deck.reload(one.id))}>
                <Icon name="reload" />
              </button>
              <button title="Opções" aria-label={`Opções de ${one.name} na grade`} onClick={(event) => void run(window.deck.menu(one.id, ...below(event.currentTarget)))}>
                <Icon name="dots" />
              </button>
            </header>
            <Body one={one} run={run} />
          </section>
        )
      })}
    </main>
  )
}
