import { Fragment, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react"
import type { Settings, State } from "../../shared/types"
import type { Run } from "./App"
import { Icon, type IconName } from "./Icon"
import { Head, Switch } from "./ui"
import { TITLES } from "./words"

const KEYS: [string, string[][]][] = [
  ["Mostrar uma conta", [["Ctrl", "1"], ["Ctrl", "4"]]],
  ["Recarregar a conta ativa", [["F5"]]],
  ["Recolher ou abrir a lateral", [["Ctrl", "B"]]],
]

type Tab = "accounts" | "farm" | "computer" | "notices" | "keys" | "app"
const TABS: { id: Tab; icon: IconName; title: string }[] = [
  { id: "accounts", icon: "two", title: "Contas" },
  { id: "farm", icon: "play", title: "Farm" },
  { id: "computer", icon: "one", title: "Computador" },
  { id: "notices", icon: "bell", title: "Avisos" },
  { id: "keys", icon: "keys", title: "Atalhos" },
  { id: "app", icon: "update", title: "O app" },
]

/** Uma linha com um botão no lugar da chave. */
const Line = ({ title, text, children }: { title: ReactNode; text: ReactNode; children: ReactNode }) => (
  <div className="line">
    <span className="text">
      {title}
      <small>{text}</small>
    </span>
    {children}
  </div>
)

export function SettingsPage({ state, run, close }: { state: State; run: Run; close(): void }) {
  const { version, step, next, progress } = state.update
  const title = useRef<HTMLHeadingElement>(null)
  // Com uma versão nova esperando, é ela que a pessoa veio ver.
  const [tab, setTab] = useState<Tab>(next ? "app" : "accounts")
  const turn = (event: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const to = TABS.at((TABS.findIndex((one) => one.id === tab) + step) % TABS.length)!
    setTab(to.id)
    document.getElementById(`tab-${to.id}`)?.focus()
  }
  useEffect(() => title.current?.focus(), [])
  const option = (key: keyof Settings, title: string, text: string) => (
    <label className="line">
      <span className="text">
        {title}
        <small>{text}</small>
      </span>
      <Switch on={state.settings[key]} turn={(on) => void run(window.deck.settings({ [key]: on }))} />
    </label>
  )
  return (
    <main className="page settings" onKeyDown={(event) => event.key === "Escape" && close()}>
      <div>
        <Head title="Ajustes" text="Cada mudança vale na hora." focus={title}>
          <button className="bare" aria-label="Fechar os ajustes" title="Fechar (Esc)" onClick={close}>
            <Icon name="close" />
          </button>
        </Head>
        <div className="tabs" role="tablist" aria-label="Ajustes" onKeyDown={turn}>
          {TABS.map((one) => (
            <button key={one.id} id={`tab-${one.id}`} role="tab" aria-selected={tab === one.id} aria-controls="tab" tabIndex={tab === one.id ? 0 : -1} onClick={() => setTab(one.id)}>
              <Icon name={one.icon} />
              {one.title}
              {one.id === "app" && next && <i className="sign" title="Há uma versão nova" />}
            </button>
          ))}
        </div>
        <div className="panel options" id="tab" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === "accounts" && (
            <>
              {option("freezeHidden", "Congelar contas fora da tela", "O jogo continua rodando, mas para de ser desenhado. Poupa a placa de vídeo.")}
            </>
          )}
          {tab === "farm" && (
            <>
              {(["twitch", "kick"] as const).map((platform) => {
                const { signed } = state.lives[platform]
                return (
                  <Line key={platform} title={`Conta da ${TITLES[platform]}`} text={signed ? "Vinculada. O farm usa esta conta." : "Nenhuma conta vinculada."}>
                    <button onClick={() => void run(signed ? window.deck.signOut(platform) : window.deck.signIn(platform))}>{signed ? "Sair da conta" : "Vincular"}</button>
                  </Line>
                )
              })}
              {option("hideFarmed", "Ocultar os canais na lateral", "Em vez dos canais, a lateral mostra só os sites das lives e os pontos de hoje.")}
              {option("syncChannels", "Seguir os streamers do PokeIdle", "Quem entra na lista do jogo entra nas suas listas, e quem sai do jogo também sai. Os canais que você adicionou ficam.")}
            </>
          )}
          {tab === "computer" && (
            <>
              {option("startWithWindows", "Iniciar com o Windows", "O app abre escondido, na bandeja.")}
              {option("closeToTray", "Fechar para a bandeja", "As contas seguem rodando com a janela fechada. Para encerrar, use Sair no ícone da bandeja.")}
              {option("keepAwake", "Não deixar o computador dormir", "Vale enquanto houver uma conta aberta ou uma live em andamento. A tela ainda pode apagar.")}
            </>
          )}
          {tab === "notices" && (
            <>
              {option("noticeFall", "Uma conta caiu", "Se o jogo fechar, travar ou não abrir.")}
              {option("noticeCall", "Uma live precisa de você", "Se a Twitch ou a Kick pedir login ou verificação. O farm fica parado até você resolver.")}
              {option("noticeLive", "Um canal entrou ao vivo", "Vale para todos os canais das suas listas.")}
            </>
          )}
          {tab === "keys" && (
            <>
              {KEYS.map(([text, groups]) => (
                <div className="line" key={text}>
                  <span className="text">{text}</span>
                  <span className="keys">
                    {groups.map((keys, i) => (
                      <Fragment key={keys.join()}>
                        {i > 0 && "a"}
                        {keys.map((key) => <kbd key={key}>{key}</kbd>)}
                      </Fragment>
                    ))}
                  </span>
                </div>
              ))}
            </>
          )}
          {tab === "app" && (
            <>
              <Line
                title={next ? `A versão ${next.version} está disponível` : `Versão ${version}`}
                text={next ? `Você tem a ${version}. O download tem ${Math.round(next.size / 1024 / 1024)} MB, e as contas voltam sozinhas depois de instalar.` : step === "current" ? "É a mais recente." : step === "checking" ? "Procurando..." : "O app procura versões novas sozinho."}
              >
                {next ? (
                  <button className="paper" disabled={step === "downloading" || step === "installing"} onClick={() => void run(window.deck.update("install"))}>
                    {step === "downloading" ? `Baixando, ${progress ?? 0}%` : step === "installing" ? "Instalando" : step === "failed" ? "Tentar de novo" : "Atualizar"}
                  </button>
                ) : (
                  <button disabled={step === "checking"} onClick={() => void run(window.deck.update("check"))}>Procurar</button>
                )}
              </Line>
              {step === "failed" && <p className="problem">A atualização não foi instalada. Confira a internet e tente de novo.</p>}
              {next && next.notes.length > 0 && <ul className="notes">{next.notes.map((one) => <li key={one}>{one}</li>)}</ul>}
              <Line title="Registros" text="Um arquivo por dia com as falhas do app. Fica só neste computador.">
                <button onClick={() => void run(window.deck.logs())}>Abrir pasta</button>
              </Line>
            </>
          )}
        </div>
          {tab === "app" && <p className="foot">App independente, sem vínculo com a equipe do PokeIdle. Contas e logins ficam só neste computador.</p>}
      </div>
    </main>
  )
}
