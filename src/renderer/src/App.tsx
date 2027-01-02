import { useEffect, useRef, useState } from "react"
import type { Layout, State, Usage } from "../../shared/types"
import { Cells } from "./Cells"
import { Icon, type IconName } from "./Icon"
import { FarmPage } from "./Lives"
import { PricesPage } from "./Prices"
import { SettingsPage } from "./Settings"
import { Sidebar } from "./Sidebar"
import { Today } from "./Today"
import { megabytes } from "./words"

const LAYOUTS: { size: Layout; icon: IconName; label: string }[] = [
  { size: 1, icon: "one", label: "Ver 1 conta" },
  { size: 2, icon: "two", label: "Ver 2 contas" },
  { size: 4, icon: "four", label: "Ver 4 contas" },
]

export type Page = "today" | "accounts" | "settings" | "farm" | "prices"
type Message = { text: string; problem: boolean } | null

export type Run = (asked: Promise<string | null>) => Promise<void>
/** Onde o nome está sendo editado: na lateral ou na moldura. */
export type Naming = { id: string; at: "side" | "cell" } | null

export function App() {
  const [state, setState] = useState<State>()
  const [usage, setUsage] = useState<Usage>({ accounts: {}, lives: {}, total: 0, processor: null })
  const [message, setMessage] = useState<Message>(null)
  const [page, setPage] = useState<Page>("today")
  const [naming, setNaming] = useState<Naming>(null)
  /** Para onde o Esc volta, e quem tinha o teclado. */
  const before = useRef<{ page: Page; focus: HTMLElement | null }>({ page: "today", focus: null })

  useEffect(() => {
    const off = [
      window.deck.onState(setState),
      window.deck.onUsage(setUsage),
      window.deck.onSay((text) => setMessage({ text, problem: false })),
      window.deck.onRename((id) => {
        void window.deck.settings({ compact: false })
        setNaming({ id, at: "side" })
      }),
      window.deck.onPlatform((platform) => {
        void window.deck.cover(true)
        setPage("farm")
        // O aviso era de um dos sites: a tela abre nele.
        setTimeout(() => document.getElementById(`farm-${platform}`)?.scrollIntoView({ block: "nearest" }), 100)
      }),
      window.deck.onAccounts(() => {
        void window.deck.cover(false)
        setPage("accounts")
      }),
    ]
    void window.deck.cover(true)
    void window.deck.state().then(setState)
    return () => off.forEach((stop) => stop())
  }, [])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 6000)
    return () => clearTimeout(timer)
  }, [message])

  if (!state) return null
  const run: Run = async (asked) => {
    const text = await asked
    if (text) setMessage({ text, problem: true })
  }
  const go = (next: Page) => {
    if (next === page) return
    const { shown } = state.lives
    if (shown) void run(window.deck.showChannel(shown.platform, null))
    before.current = { page, focus: document.activeElement as HTMLElement }
    setPage(next)
    void run(window.deck.cover(next !== "accounts"))
  }
  const back = () => {
    const { page: last, focus } = before.current
    go(last === page ? "today" : last)
    focus?.focus()
  }
  const show = (id: string) => {
    void run(window.deck.show(id))
    go("accounts")
  }
  const add = () => {
    void run(window.deck.add(""))
    go("accounts")
  }
  const rename = (id: string) => (name: string | null) => {
    setNaming(null)
    if (name !== null) void run(window.deck.rename(id, name))
  }
  const shared = { state, usage, run, naming, setNaming, rename, add, show }

  return (
    <div className={state.settings.compact ? "app compact" : "app"}>
      <Sidebar {...shared} page={page} go={go} back={back} />
      <header className="top">
        {page === "accounts" && (
          <>
            <div className="sizes" role="group" aria-label="Contas na tela">
              {LAYOUTS.map(({ size, icon, label }) => (
                <button key={size} title={label} aria-label={label} aria-pressed={state.layout === size} onClick={() => void run(window.deck.layout(size))}>
                  <Icon name={icon} />
                </button>
              ))}
            </div>
            <button className="toggle" aria-pressed={state.settings.freezeHidden} title="O jogo continua rodando, mas para de ser desenhado" onClick={() => void run(window.deck.settings({ freezeHidden: !state.settings.freezeHidden }))}>
              <Icon name="flake" />
              Congelar fora da tela
            </button>
          </>
        )}
        <p role="status" className={message?.problem ? "message problem" : "message"}>{message?.text}</p>
        {page === "accounts" && usage.total > 0 && (
          <p className="total" title="Memória do app inteiro. Inclui a interface, a rede e o vídeo, que são de todas as contas.">{megabytes(usage.total)} no total</p>
        )}
      </header>
      {page === "today" ? (
        <Today {...shared} farm={() => go("farm")} />
      ) : page === "settings" ? (
        <SettingsPage state={state} run={run} close={back} />
      ) : page === "accounts" ? (
        <Cells {...shared} />
      ) : page === "prices" ? (
        <PricesPage state={state} run={run} />
      ) : (
        <FarmPage state={state} usage={usage} run={run} />
      )}
    </div>
  )
}
