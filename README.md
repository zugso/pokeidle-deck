# Zugso Deck

App de Windows para jogar PokeIdle com até 4 contas na mesma janela. É independente, sem vínculo com a equipe do jogo.

## Usar

1. Baixe o instalador em [Releases](https://github.com/zugso/pokeidle-deck/releases/latest). O app não tem assinatura digital: se o Windows avisar, clique em **Mais informações** e **Executar assim mesmo**.
2. Clique em **Adicionar conta** e faça o login na página do jogo. O perfil recebe o seu nick sozinho.
3. Clique numa conta para abrir o jogo, e escolha no topo se quer ver 1, 2 ou 4 contas de uma vez.

O **Dashboard**, a tela de entrada, mostra como está tudo, a última imagem de cada conta e a linha do dia: uma faixa de 24 horas por conta e por site de lives. Amarelo é queda, estrela é baú. Clique numa faixa para ver só o que aconteceu nela, e use as setas da data para os dias anteriores.

- **Congelar:** a conta vira uma foto em preto e branco, e o jogo continua rodando. Contas fora da tela já ficam assim, e dá para mudar isso em Ajustes. A foto é refeita a cada 5 minutos.
- **Nome:** dê dois cliques nele para mudar. Apague tudo para voltar ao nick.
- **Ordem:** arraste as contas na lateral.
- **Memória:** cada conta mostra quantos MB usa. O total, no topo, inclui a interface, a rede e o vídeo.
- **Atalhos:** Ctrl+1 a Ctrl+4 mostram uma conta, F5 recarrega a ativa e Ctrl+B recolhe a lateral.
- **Fechar a janela** deixa as contas rodando na bandeja. Para encerrar, use **Sair** no ícone da bandeja.
- **Fechar uma conta** guarda o login. **Remover** apaga.

## Lives

1. Na lateral, abra **Twitch** ou **Kick** e entre na sua conta. É uma por site.
2. Adicione canais, em ordem de prioridade. Dá para colar vários de uma vez, e arrastar para mudar. Na Kick, **Adicionar os que dão bônus** junta os canais que dão bônus do PokeIdle.
3. Escolha quantas lives tocar ao mesmo tempo, de nenhuma a 4.

O app assiste aos primeiros de cada site que estiverem ao vivo, fora da tela, sem som e na menor qualidade que o canal oferece (160p, quando existe). Ele coleta os baús da Twitch e soma pontos, baús e tempo.

- **Histórico:** os pontos de cada dia, em 7, 30 ou 90 dias. Passe o mouse numa barra para ver o dia.
- **Abrir canal** mostra a live dentro do app, para você resgatar recompensas. O app nunca resgata sozinho.
- **Pausar farm** fica na lateral e no ícone da bandeja.
- Se o login expirar ou o site pedir uma verificação de humano, o farm daquele site para e você recebe um aviso.

Assistir de forma automática pode contrariar as regras da Twitch e da Kick. O risco é de quem usa.

## Atualizar

Quando sai uma versão nova, um botão aparece sozinho na lateral em até 2 minutos. Um clique baixa, confere o arquivo, instala e abre o app de novo, em cerca de um minuto. Nada é instalado sem esse clique.

## Regras do jogo

Os [termos do PokeIdle](https://pokeidle.io/termos) permitem até 4 contas por pessoa e proíbem VPN, proxy e programas que joguem por você. Por isso o app não clica nem altera nada dentro do jogo, e a única coisa que ele consulta é o seu nick. Não deixe outro app com as mesmas contas aberto junto: o limite de 4 conexões vale para a rede toda.

## Dados

Ficam só neste computador, em `%APPDATA%\Zugso Deck`: contas, canais, ajustes, logins, histórico de 30 dias, totais de 90 dias das lives e registros de 14 dias.

## Desenvolver

Precisa do Windows e do Node.js 24. Comece com `npm install`.

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app para desenvolver |
| `npm run typecheck` e `npm test` | Confere tipos e lógica |
| `npm run test:app` | Testa o app aberto contra um jogo de mentira |
| `npm run package` | Gera o instalador em `dist/versoes` |
| `npm run test:update` | Instala e atualiza de verdade um app de teste à parte |
| `npm run publish` | Publica a versão para o botão Atualizar |

### Lançar uma versão

1. Aumente a versão no `package.json` e escreva `docs/versoes/<versão>.md`, um item por linha com `- `. Esse texto aparece para quem usa o app.
2. Rode `npm run typecheck`, `npm test`, `npm run package` e os testes do app no que foi gerado.
3. Salve no Git, envie para a `main` e rode `npm run publish`.

As regras e as partes do código estão em [docs/como-funciona.md](docs/como-funciona.md).

### Contribuir

Erros e ideias são bem-vindos nas issues. Antes de enviar uma mudança, rode `npm run typecheck`, `npm test` e `npm run test:app`. Mudanças que façam o app jogar pela pessoa, passar de 4 contas, fingir presença em lives ou responder a verificações não serão aceitas.

Se achar uma falha de segurança, não abra uma issue: use **Report a vulnerability**, na aba **Security** do repositório.

## Licença

[MIT](LICENSE). Os projetos de terceiros que o app usa estão em [LICENCAS-DE-TERCEIROS.md](LICENCAS-DE-TERCEIROS.md).
