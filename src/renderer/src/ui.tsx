import type { ReactNode } from "react"
import { Icon } from "./Icon"
import { below } from "./words"

/** O alto de toda tela: o nome e uma frase à esquerda, o que se pode fazer à direita. */
export const Head = ({ title, text, focus, children }: { title: string; text?: ReactNode; /** Recebe o teclado quando a tela abre. */ focus?: React.Ref<HTMLHeadingElement>; children?: ReactNode }) => (
  <header className="page-head">
    <div>
      <h1 ref={focus} tabIndex={-1}>{title}</h1>
      {text && <p>{text}</p>}
    </div>
    {children}
  </header>
)

/** Um assunto: o título com o que vale para ele, e as linhas embaixo. */
export const Panel = ({ id, title, icon, note, side, className = "", children }: { id?: string; title: string; icon?: Parameters<typeof Icon>[0]["name"]; note?: ReactNode; /** À direita do título. */ side?: ReactNode; className?: string; children: ReactNode }) => (
  <section id={id} className={`panel ${className}`} aria-label={title}>
    <header>
      <h2>{icon && <Icon name={icon} />}{title}</h2>
      {note && <span className="note-text">{note}</span>}
      {side && <div className="side-actions">{side}</div>}
    </header>
    {children}
  </section>
)

/** Uma escolha que abre a lista com o visual do app, por cima de tudo. */
export function Choice({ label, value, options, pick }: { label: string; value: string; options: { id: string; label: string }[]; pick(id: string): void }) {
  const now = options.find((one) => one.id === value)?.label ?? value
  const open = async (button: HTMLElement) => {
    const id = await window.deck.choose(label, ...below(button), options, value)
    if (id && id !== value) pick(id)
  }
  return (
    <button type="button" className="choice" aria-haspopup="menu" aria-label={`${label}: ${now}`} onClick={(event) => void open(event.currentTarget)}>
      {now}
      <Icon name="open" />
    </button>
  )
}

export const Switch = ({ label, on, turn }: { label?: string; on: boolean; turn(on: boolean): void }) => <input type="checkbox" role="switch" aria-label={label} checked={on} onChange={(event) => turn(event.target.checked)} />
