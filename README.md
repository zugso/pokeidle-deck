<div align="center">

<img src="build/icon.png" width="112" alt="">

# Zugso Deck

**Até 4 contas do PokeIdle numa janela só, com farm de lives da Twitch e da Kick.**

Gratuito, de código aberto e sem cadastro no app.

[**Baixar para Windows**](https://github.com/zugso/pokeidle-deck/releases/latest) | [Como usar](#como-usar) | [Lives](#farm-de-lives) | [Dúvidas](#dúvidas) | [Desenvolver](#desenvolver)

</div>

![Dashboard com um cartão por conta, o que o farm rendeu e o que aconteceu no dia](docs/imagens/dashboard.png)

<sub>Telas reais do app, com os nomes das contas trocados.</sub>

## O que ele faz

- **Contas lado a lado.** Veja 1, 2 ou 4 jogos de uma vez. Cada conta tem o próprio login.
- **Mais leve.** Contas fora da tela continuam jogando, mas deixam de ser desenhadas. O app mostra quantos MB cada uma usa.
- **Farm de lives.** Assiste às lives da Twitch e da Kick sem som e na menor qualidade, e coleta os baús da Twitch.
- **Streamers do PokeIdle.** Copia a lista do jogo, mostra quantos estão online e assiste a quem estiver ao vivo.
- **Dashboard.** Mostra como está cada conta, quanto ela jogou no dia, se caiu e quanto o farm rendeu.
- **Resgate automático.** Troca os pontos dos canais pelo bônus do PokeIdle que você escolher.
- **Precificar Pokémon.** Copie a ficha do jogo e veja o preço sugerido: Shiny pela tabela da staff, em gemas; os outros pelas vendas parecidas do Mercado, em ouro e em gemas.
- **Volta sozinho.** Se um jogo cai ou a internet falha, o app tenta de novo.
- **Atualização com um clique.** Um botão aparece na lateral quando sai uma versão nova.

O app **não joga por você**: não clica nem altera nada dentro do jogo, e não compra nem vende nada.

## Instalar

1. Baixe o arquivo `zugso-deck-<versão>.exe` em [Releases](https://github.com/zugso/pokeidle-deck/releases/latest).
2. Abra o arquivo. O app não tem assinatura digital, então o Windows pode avisar: clique em **Mais informações** e em **Executar assim mesmo**.

Precisa do Windows 10 ou 11 de 64 bits. Para conferir o arquivo, compare o SHA-256 dele com o do `versao.json` da mesma versão:

```powershell
Get-FileHash .\zugso-deck-*.exe
```

## Como usar

1. Clique em **Adicionar conta** e faça o login na página do próprio jogo. O perfil recebe o seu nick sozinho.
2. Clique numa conta da lateral para abrir o jogo.
3. No topo, escolha se quer ver 1, 2 ou 4 contas.

![O PokeIdle aberto dentro do app](docs/imagens/jogo.png)

![Quatro contas na mesma janela](docs/imagens/contas.png)

| Para | Faça |
|---|---|
| Renomear uma conta | Dois cliques no nome. Apague tudo para voltar ao nick |
| Mudar a ordem | Arraste a conta na lateral |
| Congelar, silenciar, recarregar ou remover | Botão direito na conta, ou os três pontos |
| Mostrar uma conta | `Ctrl+1` a `Ctrl+4` |
| Recarregar a conta ativa | `F5` |
| Recolher a lateral | `Ctrl+B` |

- **Congelar** troca o jogo por uma foto em preto e branco. Ele continua rodando, e a foto é refeita a cada 5 minutos.
- **Fechar a janela** deixa as contas rodando na bandeja. Para encerrar, use **Sair** no ícone da bandeja. Dá para mudar isso em Ajustes.
- **Fechar uma conta** guarda o login. **Remover** apaga.
- **No Dashboard**, a barra de cada conta mostra o dia: claro é rodando, amarelo é queda. Use as setas da data para ver os dias anteriores.

## Precificar Pokémon

1. Na lateral, abra **Precificar**.
2. Copie a ficha do Pokémon no jogo, do nome até "Stats-base", e cole no campo **Ficha do jogo**. Os campos de espécie, Shiny, nível, potência, qualidade e IVs são preenchidos sozinhos; também dá para preencher tudo à mão.
3. **Shiny:** o preço sai na hora pela tabela da staff, em gemas, com a conta linha por linha, a faixa de flutuação e a nota na evolução final (veja de onde ela veio).
4. **Não Shiny:** o app compara com as vendas parecidas dos últimos 30 dias registradas no Mercado do PokeIdle Guide e mostra a mediana em ouro e em gemas, a faixa e as vendas mais recentes. Sem a ficha completa, dá para digitar a nota do Pokémon.

A conta é feita no seu computador. Para os não Shiny, o app só baixa o índice e o arquivo público de vendas daquela espécie em `pokeidleguide.io`; para os Shiny, não consulta nada.

## Farm de lives

![Tela Farm com Twitch e Kick lado a lado, quem está sendo assistido e a fila](docs/imagens/farm.png)

1. Na lateral, abra **Farm**. Twitch e Kick ficam lado a lado, cada uma com a sua conta, fila, pontos e canais. Ligue a chave no topo: sem conta vinculada, o app pede para você entrar num dos sites.
2. Os streamers do PokeIdle já vêm nas listas da Twitch e da Kick. Para conferir se a lista mudou, abra uma conta e clique em **Twitch** ou em **Kick** no jogo: o app copia a nova.
3. Em cada site, escolha quantas lives tocar ao mesmo tempo, de nenhuma a 4. Cada uma ocupa cerca de 500 MB.

O app assiste a quem estiver ao vivo e mostra há quanto tempo está em cada live, quantos pontos ela rendeu e o seu saldo. Os outros online ficam numa fila numerada: quando uma live acaba, entra o número 1.

- **Fila:** arraste para mudar a ordem. **Assistir** fura a fila, e **Pular** chama o próximo.
- **Seus canais:** dá para adicionar outros, vários de uma vez.
- **Histórico:** os pontos de cada dia, em 7, 30 ou 90 dias.
- **Resgate automático:** ligue a chave no topo da tela Farm e escolha o bônus do PokeIdle. Quando um canal junta pontos, o app resgata na página dele, com a reserva por canal e o limite de horas por dia que você definir. Vincule a Twitch e a Kick dentro do jogo antes; começa desligado.
- **Abrir canal:** clique na foto do streamer para ver a página dela dentro do app.
- **Login expirado ou verificação de humano:** o farm daquele site para, e você recebe um aviso.

> [!WARNING]
> Assistir a lives de forma automática pode contrariar as regras da Twitch e da Kick. O risco é de quem usa.

## Regras do PokeIdle

Os [termos do jogo](https://pokeidle.io/termos) permitem até 4 contas por pessoa e proíbem VPN, proxy e programas que joguem por você. O app foi feito em volta disso:

- não deixa passar de 4 contas;
- só consulta duas coisas no jogo: o seu nick e a lista pública de streamers, quando você a abre;
- deixa qualquer verificação de humano para você responder.

Não deixe outro app aberto com as mesmas contas: o limite de 4 conexões vale para a rede toda.

## Privacidade

Tudo fica no seu computador, em `%APPDATA%\Zugso Deck`: contas, canais, ajustes, logins, 30 dias de histórico, 90 dias de pontos e 14 dias de registros.

- O app não tem servidor próprio, anúncios nem coleta de dados.
- Você digita a senha na página do próprio site. O app não lê senhas nem tokens, e os registros não os guardam.
- Sem contar os sites que você abre, ele só acessa a Twitch e a Kick, para saber quem está ao vivo, o PokeIdle Guide, para baixar as vendas públicas do Mercado quando você precifica um Pokémon que não é Shiny, e o GitHub, para procurar versões novas. Nada das suas contas é enviado nesses pedidos.

## Dúvidas

<details>
<summary><b>O Windows diz que o app não é reconhecido. É vírus?</b></summary>

Esse aviso aparece para programas sem assinatura digital, que é paga. O código está todo aqui, e dá para gerar o instalador você mesmo com `npm run package`.
</details>

<details>
<summary><b>Como atualizo?</b></summary>

Quando sai uma versão nova, um botão aparece na lateral em até 2 minutos. Um clique baixa, confere o arquivo, instala e abre o app de novo. Nada é instalado sem esse clique.
</details>

<details>
<summary><b>Está pesando no meu computador.</b></summary>

Diminua quantas lives tocam ao mesmo tempo, que é o que mais pesa. Depois, confira em **Ajustes** se **Congelar contas fora da tela** está ligado, e feche as contas que não estiver usando.
</details>

<details>
<summary><b>A lista de streamers não apareceu.</b></summary>

Confira se **Seguir os streamers do PokeIdle** está ligado em **Ajustes**. Se faltar alguém novo, abra uma conta e clique em **Twitch** ou **Kick** dentro do jogo. O app só lê a lista enquanto ela está na tela.
</details>

<details>
<summary><b>Como desinstalo?</b></summary>

Pelas configurações do Windows, em **Aplicativos**. Para apagar também os logins e o histórico, exclua a pasta `%APPDATA%\Zugso Deck`.
</details>

## Desenvolver

Precisa do Windows e do [Node.js](https://nodejs.org) 24. O app usa Electron, React e TypeScript.

```powershell
git clone https://github.com/zugso/pokeidle-deck.git
cd pokeidle-deck
npm install
npm run dev
```

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app para desenvolver |
| `npm run typecheck` e `npm test` | Confere tipos e lógica |
| `npm run test:app` | Testa o app aberto contra um jogo, uma Twitch e uma Kick de mentira |
| `npm run package` | Gera o instalador em `dist/versoes` |
| `npm run test:update` | Instala e atualiza de verdade um app de teste à parte |
| `npm run publish` | Publica a versão para o botão Atualizar. Só para quem mantém o projeto |

As partes do código e as regras que ele precisa respeitar estão em [docs/como-funciona.md](docs/como-funciona.md).

<details>
<summary><b>Lançar uma versão</b></summary>

1. Aumente a versão no `package.json` e escreva `docs/versoes/<versão>.md`, um item por linha com `- `. Esse texto aparece para quem usa o app.
2. Rode `npm run typecheck`, `npm test`, `npm run package` e os testes do app no que foi gerado.
3. Salve no Git, envie para a `main` e rode `npm run publish`.
</details>

### Contribuir

Erros e ideias são bem-vindos nas [issues](https://github.com/zugso/pokeidle-deck/issues). Antes de enviar uma mudança, rode `npm run typecheck`, `npm test` e `npm run test:app`.

Não serão aceitas mudanças que façam o app jogar pela pessoa, passar de 4 contas, fingir presença em lives ou responder a verificações de humano.

Achou uma falha de segurança? Não abra uma issue: use [**Report a vulnerability**](https://github.com/zugso/pokeidle-deck/security/advisories/new).

## Licença

[MIT](LICENSE). Os projetos de terceiros que o app usa estão em [LICENCAS-DE-TERCEIROS.md](LICENCAS-DE-TERCEIROS.md).

O Zugso Deck é independente e não tem vínculo com o PokeIdle, a Twitch, a Kick ou os donos de Pokémon.
