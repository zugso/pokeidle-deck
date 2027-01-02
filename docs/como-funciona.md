# Como o Zugso Deck funciona

## Regras que o código precisa respeitar

**No jogo.** Os [termos do PokeIdle](https://pokeidle.io/termos) permitem ferramentas que dão acesso ao jogo e que só consultam dados. Proíbem programas que joguem, cliquem ou negociem pela pessoa, mais de 4 contas por pessoa, VPN e proxy. Por isso:

- O app não altera as páginas do jogo, não clica nelas e não lê a conexão delas.
- Só duas coisas são consultadas: o nick de quem entrou e a lista pública de streamers. Em login por Google ou Discord, o jogo o guarda junto da sessão: a busca acontece dentro da página, e só o nick sai dela. O token nunca.
- A lista de streamers é lida da tela, e só enquanto a pessoa está com a janela Twitch ou Kick do jogo aberta. O app não abre essas janelas por ela.
- São no máximo 4 contas, e o app nunca configura proxy nem se disfarça de outro navegador.
- Uma verificação de humano é sempre respondida pela pessoa.

**Nas lives.** O vídeo toca de verdade, sem som e na menor qualidade do canal. O app não finge presença, não usa o login para chamar serviços internos dos sites e não responde a verificações. Só resgata os bônus do PokeIdle, e só se a pessoa ligar o resgate automático. É uma conta por site. Assistir de forma automática pode contrariar as regras da Twitch e da Kick.

**Com os dados.** Tudo fica no computador. Senhas, tokens e valores de cookie nunca são lidos nem vão para os registros. Para os Pokémon não Shiny, a tela Precificar baixa do PokeIdle Guide só o arquivo público de vendas da espécie, sem nada das contas.

## Partes

| Pasta ou arquivo | O que faz |
|---|---|
| `src/main/index.ts` | Janela, bandeja, atalhos e os pedidos da interface |
| `src/main/accounts.ts` | Lista de contas, ordem, nome e espaços da grade |
| `src/main/views.ts` | A página de cada conta: abrir, congelar, foto, quedas |
| `src/main/guard.ts`, `links.ts` | Permissões, janelas de login e links |
| `src/main/lives/rules.ts`, `totals.ts` | O que assistir e a soma por dia. Sem Electron, fáceis de testar |
| `src/main/lives/sites.ts` | O que muda entre Twitch e Kick |
| `src/main/lives/partners.ts` | A lista de streamers que o jogo mostra |
| `src/main/overlay.ts` | A camada dos menus e das perguntas |
| `src/main/lives/lives.ts` | As páginas das lives, leituras, falhas e login |
| `src/main/history.ts` | O que rodou e o que aconteceu, por 30 dias |
| `src/main/updates.ts` | Procura, baixa, confere e instala versões |
| `src/main/mercado.ts` | Baixa e guarda as vendas públicas do Mercado do PokeIdle Guide, pedidas pela tela Precificar |
| `src/shared`, `src/shared/precificar/` | Tipos, grade, frases do Dashboard e versões; regras do precificador (nota, evolução, tabela Shiny e comparação com o Mercado), sem Electron |
| `src/renderer` | A interface, em React. Só mostra o estado e envia pedidos |

Cada conta e cada site de live tem a própria partição do Electron, com login separado. As páginas de fora rodam isoladas, sem acesso à interface nem ao Node.

## Comportamentos que não são óbvios

- **Congelar** tira a página da janela. Ela continua rodando na velocidade normal e deixa de ser desenhada. De tempos em tempos o app tira uma foto, para a pessoa notar um aviso do jogo.
- **As páginas ficam por cima da interface.** Por isso menus e perguntas ficam numa camada à parte, por cima de tudo (`src/main/overlay.ts`), e as outras telas tiram as páginas da frente.
- **As fotos das contas** são tiradas numa janela que existe só naquele instante, fora dos monitores. O navegador não tem imagem de uma página que nunca apareceu inteira.
- **Sair pergunta antes** quando o jogo avisa que há uma entrada paga em uso.
- **Quem está ao vivo** vem de uma consulta pública, sem login. Na Twitch, a miniatura só existe para quem está ao vivo. Na Kick, é a página pública do canal.
- **Os streamers do PokeIdle** ficam guardados depois de lidos uma vez. Até lá, vale a lista que vem com o app, em `official.ts`. Quem sai da lista do jogo sai das listas do app, menos os canais que a pessoa pôs. Um streamer que ela tirou não volta sozinho.
- **A fila.** Quem está sendo assistido fica até sair do ar, falhar 3 vezes ou a pessoa passar a vez. Uma live que começa depois espera na fila, na ordem da lista.
- **O farm** só conta como ligado com uma conta vinculada. Desligado, o app ainda consulta quem está ao vivo, para a contagem das telas.
- **O resgate automático** (`src/main/lives/redeem.ts`) usa a página do canal, como a pessoa faria, porque nenhum dos sites tem API para quem assiste. Só clica num bônus com o preço esperado e o nome exato, que pode estar no texto do botão ou nos rótulos acessíveis (`aria-label`, `title` e o `alt` da imagem), porque a Twitch não põe o nome no texto. Só conta se o saldo cair, tenta de novo depois de 1 hora se falhar, e se desliga após 3 falhas seguidas. Um canal da fila que já tem pontos é visitado por um instante, sem tirar ninguém da vez.
- **Um ganho de pontos** é o aumento do saldo entre duas leituras da mesma página. O primeiro saldo e uma queda precisam se repetir, para um "0" passageiro não virar ganho. Se uma raid leva a página a outro canal, nada dali conta.
- **Um canal que falha 3 vezes** descansa 15 minutos. Falta de internet não conta como falha.
- **A atualização** é procurada a cada 2 minutos e quando a pessoa olha para a janela. O app só abre um arquivo com o tamanho e o SHA-256 publicados, e só depois de um clique.
- **O precificador** (`src/shared/precificar/`) roda no seu computador. A ficha colada é lida em `ficha.ts`; a nota sai de `nota.ts` e a evolução final de `potencial.ts`. Para Shiny, o preço vem da tabela da staff (`tabela-shiny.ts`), sem rede. Para os outros, o processo principal baixa de `pokeidleguide.io` o índice e o arquivo público da espécie em `/data/mercado-precos/` (`src/main/mercado.ts`, endereço trocável em teste por `DECK_MERCADO_URL`), guarda em memória por 6 horas e a interface compara localmente (`mercado.ts`). A interface não acessa a rede direto por causa do CSP; o pedido passa pelo IPC e não leva nada das contas.

## Testes

- `npm test`: a lógica.
- `npm run test:app`: o app aberto contra um jogo, uma Twitch e uma Kick de mentira, que ficam em `test/e2e`. Nenhum teste usa os sites de verdade.
- `npm run test:update`: instala e atualiza de verdade um app à parte e o desinstala no fim.

Se um site mudar a página, o lugar de ajustar é `src/main/lives/sites.ts`.
