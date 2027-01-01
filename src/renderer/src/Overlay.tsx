import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { Menu, Question, Shown } from "../../shared/types"
import { Icon } from "./Icon"

type Answer = (value: string | null) => void
/** O segundo clique de um clique duplo não pode responder à pergunta que acabou de aparecer. */
const SETTLE = 400

function MenuSheet({ menu, answer }: { menu: Menu; answer: Answer }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number }>()
  // Abre para baixo e para a direita do clique, e vira quando não cabe. A camada pode mudar de tamanho depois: na primeira vez, ela começa vazia.
  useLayoutEffect(() => {
    const place = () => {
      const { width, height } = box.current!.getBoundingClientRect()
      setAt({ left: Math.max(8, Math.min(menu.x, innerWidth - width - 8)), top: menu.y + height + 8 > innerHeight ? Math.max(8, menu.y - height) : menu.y })
    }
    place()
    ;(box.current!.querySelector<HTMLElement>('[aria-checked="true"]') ?? box.current!.querySelector("button"))?.focus()
    addEventListener("resize", place)
    return () => removeEventListener("resize", place)
  }, [menu])
  const move = (event: KeyboardEvent) => {
    const items = [...box.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
    const now = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: items.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    items.at(next % items.length)?.focus()
  }
  return (
    <div ref={box} className="menu" role="menu" aria-label={menu.label} style={at ?? { visibility: "hidden" }} onKeyDown={move}>
      {menu.items.map((item, index) =>
        item === "line" ? (
          <hr key={index} />
        ) : (
          <button key={item.id} role={item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.checked} className={item.danger ? "danger" : undefined} disabled={item.disabled} onMouseEnter={(event) => event.currentTarget.focus()} onClick={() => answer(item.id)}>
            {item.checked === undefined ? item.icon && <Icon name={item.icon} /> : <span className="tick">{item.checked && <Icon name="check" />}</span>}
            {item.label}
          </button>
        ),
      )}
    </div>
  )
}

function QuestionSheet({ question, answer }: { question: Question; answer: Answer }) {
  const box = useRef<HTMLDivElement>(null)
  // A escolha segura começa com o teclado.
  useEffect(() => box.current!.querySelector<HTMLButtonElement>("button")?.focus(), [question])
  const keep = (event: KeyboardEvent) => {
    if (!["Tab", "ArrowLeft", "ArrowRight"].includes(event.key)) return
    event.preventDefault()
    const all = [...box.current!.querySelectorAll("button")]
    const back = event.key === "ArrowLeft" || (event.key === "Tab" && event.shiftKey)
    all.at((all.indexOf(document.activeElement as HTMLButtonElement) + (back ? -1 : 1)) % all.length)?.focus()
  }
  return (
    <div ref={box} className="question" role="alertdialog" aria-modal="true" aria-labelledby="question" aria-describedby="detail" onKeyDown={keep}>
      <h2 id="question">{question.title}</h2>
      <p id="detail">{question.text}</p>
      <div>
        <button onClick={() => answer(null)}>{question.no}</button>
        {question.other && <button className="paper" onClick={() => answer("other")}>{question.other}</button>}
        <button className={question.danger ? "danger" : "paper"} onClick={() => answer("yes")}>{question.yes}</button>
      </div>
    </div>
  )
}

/** A camada por cima de tudo. Clicar fora ou apertar Esc desiste. */
export function Overlay() {
  const [sheet, setSheet] = useState<Shown | null>(null)
  const now = useRef({ id: 0, since: 0, question: false })
  const answer: Answer = (value) => {
    const { id, since, question } = now.current
    if (question && performance.now() - since < SETTLE) return
    void window.deck.answer(id, value)
  }
  useEffect(() => {
    const off = window.deck.onSheet((next) => {
      now.current = { id: next.id, since: performance.now(), question: next.type === "question" }
      setSheet(next)
    })
    const key = (event: globalThis.KeyboardEvent) => event.key === "Escape" && answer(null)
    addEventListener("keydown", key)
    return () => (off(), removeEventListener("keydown", key))
  }, [])
  if (!sheet) return null
  return (
    <div className={sheet.type === "question" ? "sheet dim" : "sheet"} onMouseDown={(event) => event.target === event.currentTarget && answer(null)} onContextMenu={(event) => event.preventDefault()}>
      {sheet.type === "menu" ? <MenuSheet key={sheet.id} menu={sheet} answer={answer} /> : <QuestionSheet key={sheet.id} question={sheet} answer={answer} />}
    </div>
  )
}
