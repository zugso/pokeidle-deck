import { useEffect, useRef } from "react"
import type { Settings, State } from "../../shared/types"
import type { Run } from "./App"
import { Icon } from "./Icon"

type Option = { key: keyof Settings; title: string; text: string }
const GROUPS: { title: string; options: Option[] }[] = [
  {
    title: "Desempenho",
    options: [
      { key: "freezeHidden", title: "Congelar contas fora da tela", text: "O jogo continua rodando, mas para de ser desenhado. Poupa a placa de vídeo." },
      { key: "keepAwake", title: "Não deixar o computador dormir", text: "Vale enquanto houver uma conta aberta ou uma live em andamento. A tela ainda pode apagar." },
    ],
  },
  {
    title: "Janela",
    options: [
      { key: "closeToTray", title: "Fechar para a bandeja", text: "As contas seguem rodando com a janela fechada. Para encerrar, use Sair no ícone da bandeja." },
      { key: "startWithWindows", title: "Iniciar com o Windows", text: "O app abre escondido, na bandeja." },
    ],
  },
  {
    title: "Avisos do Windows",
    options: [
      { key: "noticeFall", title: "Uma conta caiu", text: "Se o jogo fechar, travar ou não abrir." },
      { key: "noticeCall", title: "Uma live precisa de você", text: "Se a Twitch ou a Kick pedir login ou verificação. O farm fica parado até você resolver." },
      { key: "noticeLive", title: "Um canal entrou ao vivo", text: "Vale para os canais das suas listas." },
    ],
  },
]
const KEYS = [
  ["Ctrl+1 a Ctrl+4", "Mostrar uma conta"],
  ["F5", "Recarregar a conta ativa"],
  ["Ctrl+B", "Recolher ou abrir a lateral"],
]

export function SettingsPage({ state, run, close }: { state: State; run: Run; close(): void }) {
  const { version, step, next, progress } = state.update
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  return (
    <main className="page narrow" onKeyDown={(event) => event.key === "Escape" && close()}>
      <div>
        <header>
          <h1 ref={title} tabIndex={-1}>Ajustes</h1>
          <button aria-label="Fechar os ajustes" title="Fechar (Esc)" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.options.map(({ key, title, text }) => (
              <label key={key}>
                <span>
                  {title}
                  <small>{text}</small>
                </span>
                <input type="checkbox" role="switch" checked={state.settings[key]} onChange={(event) => void run(window.deck.settings({ [key]: event.target.checked }))} />
              </label>
            ))}
          </section>
        ))}
        <section>
          <h2>Atualização</h2>
          <div className="version">
            <p>
              {next ? `A versão ${next.version} está disponível` : `Versão ${version}`}
              <small>{next ? `Você tem a ${version}. O download tem ${Math.round(next.size / 1024 / 1024)} MB, e as contas voltam sozinhas depois de instalar.` : step === "current" ? "É a mais recente." : step === "checking" ? "Procurando..." : "O app procura versões novas sozinho."}</small>
            </p>
            {next ? (
              <button className="paper" disabled={step === "downloading" || step === "installing"} onClick={() => void run(window.deck.update("install"))}>
                {step === "downloading" ? `Baixando, ${progress ?? 0}%` : step === "installing" ? "Instalando" : step === "failed" ? "Tentar de novo" : "Atualizar"}
              </button>
            ) : (
              <button disabled={step === "checking"} onClick={() => void run(window.deck.update("check"))}>Procurar agora</button>
            )}
          </div>
          {step === "failed" && <p className="problem">A atualização não foi instalada. Confira a internet e tente de novo.</p>}
          {next && next.notes.length > 0 && <ul className="notes">{next.notes.map((one) => <li key={one}>{one}</li>)}</ul>}
        </section>
        <section>
          <h2>Atalhos</h2>
          <dl>
            {KEYS.map(([keys, text]) => (
              <div key={keys}>
                <dt>{text}</dt>
                <dd>{keys}</dd>
              </div>
            ))}
          </dl>
        </section>
        <footer>
          <small>App independente, sem vínculo com a equipe do PokeIdle. Contas e logins ficam só neste computador.</small>
          <button onClick={() => void run(window.deck.logs())}>Abrir a pasta de registros</button>
        </footer>
      </div>
    </main>
  )
}
