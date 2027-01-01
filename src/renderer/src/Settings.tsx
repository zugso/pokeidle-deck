import { Fragment, type ReactNode, useEffect, useRef } from "react"
import type { Settings, State } from "../../shared/types"
import type { Run } from "./App"
import { Icon, type IconName } from "./Icon"
import { TITLES } from "./words"

const KEYS: [string, string[][]][] = [
  ["Mostrar uma conta", [["Ctrl", "1"], ["Ctrl", "4"]]],
  ["Recarregar a conta ativa", [["F5"]]],
  ["Recolher ou abrir a lateral", [["Ctrl", "B"]]],
]

/** Um setor: o nome à esquerda e as opções à direita, todas com o controle na mesma coluna. */
const Sector = ({ icon, title, text, children }: { icon: IconName; title: string; text: string; children: ReactNode }) => (
  <section className="sector">
    <div>
      <h2><Icon name={icon} />{title}</h2>
      <small>{text}</small>
    </div>
    <div className="options">{children}</div>
  </section>
)

/** Uma linha com um botão no lugar da chave. */
const Line = ({ title, text, children }: { title: ReactNode; text: ReactNode; children: ReactNode }) => (
  <div className="option">
    <span>
      {title}
      <small>{text}</small>
    </span>
    {children}
  </div>
)

export function SettingsPage({ state, run, close }: { state: State; run: Run; close(): void }) {
  const { version, step, next, progress } = state.update
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const option = (key: keyof Settings, title: string, text: string) => (
    <label className="option">
      <span>
        {title}
        <small>{text}</small>
      </span>
      <input type="checkbox" role="switch" checked={state.settings[key]} onChange={(event) => void run(window.deck.settings({ [key]: event.target.checked }))} />
    </label>
  )
  return (
    <main className="page settings" onKeyDown={(event) => event.key === "Escape" && close()}>
      <div>
        <header>
          <h1 ref={title} tabIndex={-1}>Ajustes</h1>
          <button aria-label="Fechar os ajustes" title="Fechar (Esc)" onClick={close}>
            <Icon name="close" />
          </button>
        </header>

        <Sector icon="two" title="Contas" text="Como os jogos rodam.">
          {option("freezeHidden", "Congelar contas fora da tela", "O jogo continua rodando, mas para de ser desenhado. Poupa a placa de vídeo.")}
        </Sector>

        <Sector icon="play" title="Lives" text="O farm da Twitch e da Kick.">
          {(["twitch", "kick"] as const).map((platform) => {
            const { signed } = state.lives[platform]
            return (
              <Line key={platform} title={`Conta da ${TITLES[platform]}`} text={signed ? "Vinculada. O farm usa esta conta." : "Nenhuma conta vinculada."}>
                <button onClick={() => void run(signed ? window.deck.signOut(platform) : window.deck.signIn(platform))}>{signed ? "Sair da conta" : "Vincular"}</button>
              </Line>
            )
          })}
          {option("syncChannels", "Seguir os streamers do PokeIdle", "Quem entra na lista do jogo entra nas suas listas, e quem sai do jogo também sai. Os canais que você adicionou ficam.")}
        </Sector>

        <Sector icon="one" title="Computador" text="A janela e o Windows.">
          {option("startWithWindows", "Iniciar com o Windows", "O app abre escondido, na bandeja.")}
          {option("closeToTray", "Fechar para a bandeja", "As contas seguem rodando com a janela fechada. Para encerrar, use Sair no ícone da bandeja.")}
          {option("keepAwake", "Não deixar o computador dormir", "Vale enquanto houver uma conta aberta ou uma live em andamento. A tela ainda pode apagar.")}
        </Sector>

        <Sector icon="bell" title="Avisos" text="Notificações do Windows.">
          {option("noticeFall", "Uma conta caiu", "Se o jogo fechar, travar ou não abrir.")}
          {option("noticeCall", "Uma live precisa de você", "Se a Twitch ou a Kick pedir login ou verificação. O farm fica parado até você resolver.")}
          {option("noticeLive", "Um canal entrou ao vivo", "Vale para todos os canais das suas listas.")}
        </Sector>

        <Sector icon="keys" title="Atalhos" text="Valem com o Deck na frente.">
          {KEYS.map(([text, groups]) => (
            <div className="option" key={text}>
              <span>{text}</span>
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
        </Sector>

        <Sector icon="update" title="O app" text="Versão e registros.">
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
        </Sector>
        <footer>
          <small>App independente, sem vínculo com a equipe do PokeIdle. Contas e logins ficam só neste computador.</small>
        </footer>
      </div>
    </main>
  )
}
