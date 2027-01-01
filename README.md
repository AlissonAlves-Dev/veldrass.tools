# Veldrass Tools

[![CI](https://github.com/AlissonAlves-Dev/veldrass.tools/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AlissonAlves-Dev/veldrass.tools/actions/workflows/ci.yml)

Cinco ferramentas de fã para planejar o seu jogo no [Veldrass](https://veldrass.com): horários de boss com alertas, farm, pets, forja e pontos de atributo.
Não é um site oficial do jogo e não tem conexão com ele.

**Site no ar:** https://veldrass-tools.vercel.app

| Ferramenta | O que faz |
| --- | --- |
| **[Boss Watch](https://veldrass-tools.vercel.app/watch/)** | Horários e contagem regressiva dos world bosses no horário de Brasília, com alertas e notificações push, inclusive com o site fechado. |
| **[Calculadora de farm](https://veldrass-tools.vercel.app/calculadora/)** | Compara dois builds por XP/h, ouro/h e horas por item, e calcula a comida para world boss. |
| **[Comparar pets](https://veldrass-tools.vercel.app/pets/)** | Mostra qual de dois pets é melhor na caçada (PvE) e na Grand Arena (PvP). |
| **[Evoluir a forja](https://veldrass-tools.vercel.app/forja/)** | XP que falta, materiais, tempo e o melhor método para subir de nível. |
| **[Dicas de pontos](https://veldrass-tools.vercel.app/pontos/)** | Como distribuir os pontos de atributo na caçada e na arena, com e sem as marcas do Bestiário. |

Feito em HTML, CSS e JavaScript puros, sem dependências. Pode ser instalado como app (PWA).

## 1. Rodar no seu computador

1. Instale uma versão LTS do [Node.js](https://nodejs.org/) e abra a pasta do projeto no terminal (a que contém `package.json`).
2. Execute `npm start`.
3. Abra http://127.0.0.1:3000 no navegador.
4. Salve suas edições e recarregue a página. Ctrl+C encerra o servidor. Para mudar o HTML de uma página, veja [Editar as páginas](#editar-as-páginas); antes do commit, veja [Cache offline](#cache-offline).

Não precisa de `npm install`. Não abra os arquivos com duplo clique: use o endereço servido acima.
O servidor serve a pasta `public/` e imita a rota `/api/time` da Vercel, então a sincronização de horário funciona localmente.
Para trocar a porta: `PORT=3100 npm start` (no PowerShell: `$env:PORT=3100; npm start`).
O servidor é só para desenvolvimento e escuta apenas no próprio computador.

Testes: `npm test`. Use sempre ele, e não `node --test` direto: os testes de módulo precisam da opção `--experimental-vm-modules`, que o `npm test` passa.

## 2. Arquivos

### Editar as páginas

Os seis `public/**/index.html` são **gerados**: não os edite à mão. Mude a fonte em `paginas/` e rode `npm run paginas`. Faça commit da fonte e do HTML juntos; a Vercel publica o HTML como está no repositório, sem passo de build. O `npm test` falha se os dois não baterem.

| Para mudar | Edite |
| --- | --- |
| Um link, nome (o completo e o curto) ou ícone do menu, que os cartões da home também usam; título, descrição, CSS e scripts de uma página | `paginas/site.mjs` |
| O `<head>`, o topo ou a estrutura comum | `paginas/modelo.html` |
| O rodapé | `paginas/rodape.html` |
| Quais páginas mostram a data dos dados do jogo | `dadosDoJogo` em `paginas/site.mjs` |
| O conteúdo de uma página | `paginas/conteudo/<página>.html` |

O gerador é `ferramentas/gerar-paginas.mjs`, sem dependências. Criar ou renomear uma página ainda pede ajuste à mão em `vercel.json`, `public/sitemap.xml` e nos cartões da home (`paginas/conteudo/home.html`, cada um pede o seu ícone com `{{icone_<nome>}}`).

### Barra do celular

O menu do topo e a barra de baixo são o mesmo `<nav class="site-nav">`: quem muda é o CSS, no fim do `public/styles.css`. Ela aparece em telas de até 760 px e também com o celular deitado (toque e altura de até 500 px, com o ícone ao lado do nome), em todas as páginas, inclusive a home, onde nada fica marcado.

- `--barra` é a altura dela. O espaço no fim da página, a rolagem até âncoras e campos e o aviso do Boss Watch se ajustam por esse número, mais a área segura do aparelho.
- Com um campo de texto ou de número em foco a barra some, para não dividir a tela com o teclado. No Android, se o teclado for fechado pelo "voltar", o campo continua em foco e a barra só volta ao tocar fora dele.
- Na barra aparece o nome curto de `paginas/site.mjs`; o leitor de tela continua ouvindo o nome completo.

### Cache offline

**Mudou qualquer coisa em `public/`? Rode `npm run paginas` antes do commit.** Depois das páginas, ele roda `ferramentas/gerar-sw.mjs`, que reescreve só o bloco entre `// <gerado>` e `// </gerado>` do `public/sw.js`:

- a **lista** do offline: tudo o que está em `public/`, menos `sw.js`, `og.png`, `robots.txt` e `sitemap.xml`;
- a **versão** do cache: um hash do conteúdo desses arquivos e do código do `sw.js` fora do bloco. CRLF e LF dão o mesmo resultado.

Não edite o bloco à mão. O resto do `sw.js` (push, clique e rede primeiro) é escrito à mão, e também pede `npm run paginas`. O `npm test` falha se o bloco estiver desatualizado. Se dois PRs mexerem em `public/`, a linha da versão vai conflitar: resolva o conflito rodando o gerador de novo.

O gerador para com erro em tipo de arquivo que ele não conhece, ou em nome com espaço, `#` ou `?`.

### Dados do jogo

Três arquivos são **gerados** a partir do código do Veldrass. Não edite à mão o que é gerado.

| Arquivo | O que é gerado | O que continua à mão |
| --- | --- | --- |
| `public/calculadora/data.js` | bloco `// <gerado>`: caçadas, monstros, drops, valor dos itens e os nomes em português (`NAMES`, `HUNTNAMES`, `ITEMNAMES`) | nada |
| `public/calculadora/boss.js` | bloco `// <gerado>`: ataques dos bosses e cura das comidas | os nomes (`BOSS_NAMES`, `FOOD_NAMES`) e as contas |
| `public/forja/data.js` | o arquivo inteiro: receitas, curva de XP, valores e nomes do jogo | nada |

**Origem.** O jogo é um repositório privado: **quem tem uma cópia dele regenera tudo a partir deste repositório**. O gerador lê, como texto e sem executar nada, `config/game.php`, `config/pets.php`, `resources/js/spa/lib/i18n.ts` e `.env.example` (de onde vêm as horas por sessão da forja).

De um clone do jogo (vale o que está commitado nele):

```powershell
node ferramentas/gerar-dados.mjs --jogo C:\caminho\do\jogo
```

Ou direto do GitHub, com o [`gh`](https://cli.github.com/) logado numa conta com acesso:

```powershell
$env:VELDRASS_REPO="dono/nome"; npm run dados
```

Depois rode `npm run paginas` e `npm test`. Para só saber se o jogo mudou, sem gravar, rode `node ferramentas/gerar-dados.mjs --conferir` (com `--jogo` ou a variável): ele lista as diferenças (também a redução de dano do pet, escrita à mão no `calc-core.js`) e sai com erro se houver alguma.

**Data.** `paginas/dados-jogo.json`, escrito pelo gerador, guarda o commit do jogo, a data dele (o último que mexeu em `config/game.php` ou `config/pets.php`, no horário de Brasília) e o hash do que foi gerado. Ela diz de qual versão do código os dados saíram, não quando alguém conferiu. O `npm run paginas` grava "Dados do jogo de DD/MM/AAAA" no rodapé da calculadora, de pets, da forja e de pontos, e a caixa de regras da calculadora lê a data de lá. Por isso, depois de gerar os dados, rode `npm run paginas`: o `npm test` falha se uma página ficar com outra data.

**O que o gerador recusa**, sem gravar nada: drop ou material de item que não existe, número ausente ou negativo, chance fora de 0 a 1, caçada, monstro ou item sem nome em português no jogo (só vale o bloco `pt-BR` do `i18n.ts`), boss ou comida sem nome no `boss.js`, nome com `<` ou `>`, mecânica de boss que a calculadora não modela e contagem diferente de 8 caçadas, 24 monstros, 5 bosses e 12 comidas. Conteúdo novo no jogo pede ajuste em `ESPERADO`; boss ou comida nova pede também o nome à mão.

**Limites.** O `npm test` pega bloco editado à mão e formato quebrado, mas **não** sabe se o jogo mudou, porque não tem acesso a ele. As regras de classes, pets, marcas e arena são escritas à mão e não passam pelo gerador.

### Site (`public/`)

| Arquivo | Responsabilidade |
| --- | --- |
| `public/index.html`, `public/home.css` | Página inicial (próximo boss, um cartão por ferramenta, backup dos dados e texto sobre o jogo) |
| `public/home.js` | Painel do próximo boss na página inicial |
| `public/backup-core.js`, `public/backup.js` | Backup dos dados salvos: o que entra no arquivo, a conferência, aplicar e desfazer (núcleo sem DOM, coberto por teste) e a tela |
| `public/styles.css` | Tema e componentes compartilhados por todas as páginas, inclusive a [barra do celular](#barra-do-celular) |
| `public/ferramentas.css` | Estilo que calculadora, pets, forja e pontos dividem; o que é de uma só fica no CSS da pasta dela |
| `public/watch/index.html` | Página do Boss Watch |
| `public/app.js` | Tela do Boss Watch: cards, painel principal, cronômetro, ordem, filtro, agenda e compartilhamento |
| `public/watch/watch-core.js`, `public/watch/watch.css` | Ordem e filtro por nível dos cards (sem tela, coberto por teste) e o estilo que é só do Boss Watch |
| `public/watch/agenda-core.js` | As contas da agenda de 24 h: aberturas, dias e quanto falta (sem tela, coberto por teste) |
| `public/watch/share-core.js` | O texto para o Discord e o arquivo de calendário `.ics` (sem tela, coberto por teste) |
| `public/boss-core.js` | Ciclo dos bosses, escolha do destaque e relógio sincronizado com o servidor (sem tela, coberto por teste) |
| `public/bosses.js` | Nomes, níveis, locais e horários de referência dos bosses |
| `public/alerts.js` | Alertas de boss: escolha, aviso, som, notificação e inscrição no servidor de push |
| `public/alerts-tick.js` | Relógio em um worker, para os alertas atrasarem menos com a aba em segundo plano |
| `public/calculadora/index.html`, `public/calculadora/calc.css` | Página e estilo da calculadora de farm |
| `public/calculadora/calc.js` | Interface da calculadora |
| `public/calculadora/calc-core.js` | Regras fixas, classes e simulação (sem DOM, coberto por teste) |
| `public/calculadora/boss.js` | Comida para world boss: contas, nomes e o [bloco gerado](#dados-do-jogo) com os bosses e as comidas |
| `public/calculadora/data.js` | Monstros, caçadas e nomes em português ([bloco gerado](#dados-do-jogo)) |
| `public/calculadora/importar-core.js`, `public/calculadora/importar.js` | "Importar do jogo": lê o texto copiado do painel Poder e da tela de Atributos e calcula o ataque da arma e a defesa dos itens |
| `public/calculadora/importar-guia.js` | Passo a passo da importação: reconhece cada colagem, monta os avisos e o rascunho de 30 minutos (sem DOM, coberto por teste) |
| `public/calculadora/salvo.js` | Lê o personagem salvo na calculadora, para as páginas de pets e de pontos |
| `public/pets/index.html`, `public/pets/pets.css`, `public/pets/pets.js` | Página, estilo e interface de Comparar pets |
| `public/pets/pets-core.js` | Comparação dos pets na caçada e na Grand Arena |
| `public/forja/index.html`, `public/forja/forja.css`, `public/forja/forja.js` | Página, estilo e interface de Evoluir a forja |
| `public/forja/forja-core.js` | Cálculos da forja: XP por nível, tempo e materiais |
| `public/forja/data.js` | Receitas e curva de XP, [geradas](#dados-do-jogo) |
| `public/pontos/index.html`, `public/pontos/pontos.css`, `public/pontos/pontos.js` | Página, estilo e interface de Dicas de pontos |
| `public/pontos/pontos-core.js` | Busca da melhor distribuição de atributos e marcas, usando o núcleo da calculadora |
| `public/manifest.webmanifest`, `public/sw.js`, `public/icons/` | PWA: instalação, cache offline e recebimento das notificações. A lista e a versão do cache no `sw.js` são [geradas](#cache-offline) |
| `public/registrar-sw.js` | Liga o service worker; vai em todas as páginas |
| `public/og.png` | Imagem do cartão que aparece ao colar um link do site (1200x630) |
| `ferramentas/og.html` | Origem da `og.png`. Para regenerar, com o Chrome instalado, rode no PowerShell, na pasta do projeto: `& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 --user-data-dir="$env:TEMP\og-chrome" --screenshot="$PWD\public\og.png" "$PWD\ferramentas\og.html"` |
| `public/robots.txt`, `public/sitemap.xml` | Instruções para buscadores e a lista das páginas públicas |

### Servidor, publicação e testes

| Arquivo | Responsabilidade |
| --- | --- |
| `api/time.js` | Função da Vercel que devolve a hora do servidor |
| `server.mjs` | Servidor local de desenvolvimento |
| `ferramentas/gerar-sw.mjs` | Gera a lista e a versão do [cache offline](#cache-offline) no `public/sw.js` |
| `ferramentas/modulos.mjs`, `modulos.test.mjs` | Passagem para módulos ES, arquivo por arquivo. O primeiro carrega os scripts nos testes e guarda a lista `CLASSICOS` dos que ainda são script comum; quem vira módulo sai dela, e o gerador de páginas passa a escrever `type="module"` no `<script>` dele. Um arquivo só vira módulo quando todos que o usam já são módulos: módulo enxerga global de script comum, o contrário não. O teste barra `<script>` fora da lista sem `type="module"`, import que não existe e global criado por `window.x =` |
| `ferramentas/gerar-dados.mjs`, `ferramentas/phpparse.mjs` | Geram os [dados do jogo](#dados-do-jogo); o segundo lê os arrays em PHP como texto |
| `paginas/dados-jogo.json` | De qual versão do código do jogo os dados vieram (escrito pelo gerador) |
| `ferramentas/comparar-visual.mjs` | Prova que uma mudança de CSS não alterou o visual: compara `main` com a pasta atual (estilo calculado e captura das 6 páginas em 7 larguras). Precisa do Chrome; rode `node ferramentas/comparar-visual.mjs` e abra o relatório indicado no fim. Quando a mudança só acrescenta marcação escondida, `--ignorar "<seletor>"` tira esses elementos da leitura de estilo e do hover e foco forçados, e a captura continua valendo. `--css "<regras>"` aplica o mesmo CSS nas duas versões, para neutralizar o que mudou de propósito e provar o resto. Os estados `calc-faixa-*` capturam só a janela, onde a faixa do celular aparece. Sai com erro também se uma página soltar exceção ou se um script não carregar |
| `ferramentas/conferir-acessibilidade.mjs` | Confere, nos mesmos estados do comparador, campo, botão ou link sem nome, `<label>` solto, campos com o mesmo nome no mesmo grupo, o que se clica e o teclado não alcança, e se os botões que abrem campos (▸) respondem a Enter e espaço. Rode `node ferramentas/conferir-acessibilidade.mjs` ao mexer em campo ou botão; `--pasta main` mostra como está na `main`. Precisa do Chrome, por isso fica fora do `npm test`. Confere também o foco depois de cada ação que redesenha a tela, o link de pular e o cabeçalho de linha das tabelas, e conta o que o leitor de tela recebe ao digitar, clicar e abrir. Mede o contraste de cada texto pelos pixels (`ferramentas/contraste.mjs`), também com o mouse em cima, na faixa do celular e no aviso flutuante. O `contraste.test.mjs`, no `npm test`, barra emoji usado como ícone e cor de texto do CSS abaixo de 4,5; ícone novo é um SVG com `class="ico"`. Isso é uma aproximação: não substitui ouvir um leitor de verdade. Seção de resultado nova não leva `aria-live`: chame `anunciar` ou `anunciarMudanca` (`public/anuncio.js`) com uma frase curta. |
| `ferramentas/conferir-offline.mjs` | Instala o service worker, derruba o servidor e abre as 6 páginas: confere se todo arquivo da lista está no cache, se o script de cada uma rodou e se nada deu erro. Rode `node ferramentas/conferir-offline.mjs` ao mexer no `sw.js` ou no jeito de carregar os scripts. Precisa do Chrome |
| `ferramentas/cenarios.mjs`, `ferramentas/navegador.mjs` | O que as conferências de navegador dividem: os estados das páginas, o servidor local, o Chrome sem janela e o registro do que deu errado dentro das páginas. Os estados mexem na página pela tela (cliques e campos), nunca chamando funções dela, que num módulo não são globais |
| `vercel.json` | Rotas das ferramentas e cabeçalhos de segurança |
| `package.json` | Comandos `npm start`, `npm test`, `npm run paginas` e `npm run dados` |
| `.github/workflows/ci.yml` | Roda `npm test` no GitHub Actions em cada PR e push na `main`, ou manualmente pela aba Actions |
| `push/worker.js`, `push/webpush.js` | Cloudflare Worker que envia os alertas com o site fechado |
| `push/schema.sql`, `push/wrangler.toml`, `push/gerar-chave.mjs` | Banco, configuração e geração de chave do Worker |
| [`push/README.md`](push/README.md) | Instalação do servidor de alertas |
| `cycle.test.mjs`, `alerts.test.mjs`, `push.test.mjs` | Testes do ciclo dos bosses, dos alertas e do envio push |
| `watch.test.mjs` | Testes da ordem e do filtro do Boss Watch, inclusive os alertas dos bosses escondidos |
| `agenda.test.mjs` | Testes das contas da agenda de 24 h, com o relógio passado à mão |
| `share.test.mjs` | Testes do texto do Discord e do `.ics`: escape, acentos, fim de linha e identificador |
| `calc.test.mjs`, `boss.test.mjs` | Testes da calculadora e da comida para world boss |
| `importar.test.mjs` | Testes da importação por texto colado, só com personagens inventados |
| `backup.test.mjs` | Testes do backup, só com dados inventados |
| `paginas.test.mjs` | Confere se o HTML está em dia com `paginas/`, o menu, os links internos, a lista do service worker e o registro dele nas 6 páginas |
| `sw.test.mjs` | Executa o service worker com cache e rede falsos: instalação, limpeza dos caches antigos, rede primeiro, push e clique na notificação |
| `sw-gerador.test.mjs` | Confere se a lista e a versão do `sw.js` estão em dia, e o que faz o gerador mudá-las ou parar |
| `dados.test.mjs` | Confere se os dados gerados não foram editados à mão e têm o formato certo, e testa o gerador com um jogo inventado |
| `seo.test.mjs` | Confere as tags de compartilhamento de cada página, a `og.png`, o sitemap e o `robots.txt` |
| `pets.test.mjs`, `forja.test.mjs`, `pontos.test.mjs` | Testes de pets, forja e dicas de pontos |

## 3. A regra do ciclo dos bosses

O horário de referência é a **abertura da entrada**, não o começo da batalha.

| Fase | Intervalo desde o surgimento |
| --- | --- |
| Entrada aberta | 0 até antes de 10 minutos |
| Batalha | 10 até antes de 20 minutos |
| Espera | 20 até antes de 490 minutos |
| Novo surgimento | Exatamente aos 490 minutos |

10 + 10 + 470 = 490 minutos = 8h10. Isso corresponde ao jogo: o próximo boss começa 8 h depois do fim da batalha (batalha de 10 min + 8 h de espera).

Exemplo: Darius abre em 08/09/2026 às 03:30; a entrada fecha às 03:40; a batalha acaba às 03:50; ele surge de novo às 11:40.

O núcleo de `getBossState` usa:

```js
const elapsed = ((nowMs - boss.anchorMs) % CYCLE_DURATION + CYCLE_DURATION) % CYCLE_DURATION;
const cycleStart = nowMs - elapsed;
```

O módulo positivo permite calcular também antes da data de referência.
O contador é recalculado pelo relógio a cada atualização, sem acumular atraso.

### Horário do servidor

O site pede a hora a `/api/time` e compensa a latência da rede (usa metade do tempo de ida e volta). Se a primeira sincronização falhar, a tela usa o relógio do aparelho **com um aviso vermelho** e tenta de novo a cada 30 s. Se já havia uma referência, ela é mantida.

### Editar a referência

Em `public/bosses.js`:

```js
anchor: "2026-09-08T03:30:00-03:00"
```

Formato: ano-mês-dia, `T`, horário e deslocamento de Brasília (`-03:00`).
Não há integração com o jogo: manutenção, reinício do servidor ou um evento forçado por administrador mudam o ciclo real e exigem novo ajuste manual.
Corrija somente com uma nova referência real, observada no jogo.

### Ordem e filtro dos cards

- Os cards vêm por **quem surge antes**, com a mesma regra do painel principal: entrada aberta primeiro, em batalha por último. A outra opção é por nível. Os cards só se movem quando a ordem muda.
- O filtro por nível só esconde cards. Painel principal, título da aba, home e **alertas continuam com todos os bosses**; se um escondido tiver alerta ligado, a tela avisa e oferece mostrá-lo.
- A escolha fica no aparelho (`veldrass-boss-view-v1`) e não entra no backup.

### Próximas 24 horas

- Abaixo dos cards, com um link no painel principal. Lista as aberturas de entrada que ainda não fecharam e começam em menos de 24 h: são 14 ou 15 linhas com os cinco bosses.
- Separada em "Hoje" e "Amanhã" no horário de Brasília. "Ontem" só aparece enquanto uma entrada aberta antes da meia-noite não fecha.
- Segue o filtro por nível, mas não a ordem: é sempre por horário. O horário é o da abertura da entrada, mesmo com o cronômetro contando até a batalha.

### Compartilhar horários

- **Copiar horário** (no card) e o botão de cópia de cada linha da agenda: um boss por vez, com o horário no formato `<t:…>` do Discord, que cada pessoa lê no próprio fuso. No card vai o próximo horário do boss ou, com a entrada aberta, o atual.
- **Copiar para o Discord**: a lista inteira da agenda, com o filtro. Os 15 horários cabem numa mensagem.
- **Baixar para o calendário**: um `.ics` com os mesmos horários, em UTC, cada um com 10 min e lembrete 5 min antes. O identificador de cada evento depende só do boss e do horário, para o calendário reconhecê-lo numa segunda importação. O app do Google Agenda no Android não importa `.ics`, e há calendários que ignoram o lembrete ou não atualizam o que já foi importado.

### Alertas

- Marque os bosses e escolha quando avisar: 30, 15, 10, 5 ou 1 minuto antes, ou quando a entrada abrir.
- Com o Boss Watch aberto, o próprio site avisa na tela, com som e notificação.
- Com a opção "Avisar com o site fechado", o aviso vem por Web Push de um Cloudflare Worker ([`push/`](push/README.md)). O servidor guarda o endereço de notificação do navegador e a sua escolha de bosses e momentos; desmarcar apaga.
- No iPhone, as notificações exigem adicionar o site à tela de início e abrir por lá.

## 4. Calculadora de farm

- Compara dois cenários (A e B) para classe, atributos, marcas do Bestiário e caçada.
- Os modificadores de classe e as regras do jogo (🔒) são fixos e congelados no código; só os dados do seu personagem são editáveis.
- Os valores ficam salvos no navegador. "Copiar link com meus valores" gera um link com o seu cenário.
- "Importar do jogo" recebe o texto copiado do painel Poder (aba "Poder") e da tela de Atributos, em português ou inglês. Um passo a passo mostra onde achar cada tela e a leitura é automática ao colar. Nada sai do aparelho: o texto colado não é guardado, e o nome do personagem é ignorado. Só o que foi lido fica no navegador por até 30 minutos (para a primeira colagem sobreviver a um recarregamento), e é apagado ao aplicar, cancelar ou restaurar os padrões. Antes de gravar há uma revisão campo a campo, e depois dá para desfazer (um nível). Encantos de Dano % e de Defesa % não aparecem no texto.
- A espera extra por ciclo (latência e preparo) é fixa em 1,6 s, medida num painel de Status real de um Mago nível 111 com 191 abates/h. A calculadora não pede os seus abates/h nem ajusta o resultado por eles.
- As classes Guerreiro e Arqueiro não foram calibradas com dados reais.
- Dados de monstros, caçadas, bosses e comidas vêm do código do jogo; a data dessa versão aparece no rodapé e está em `paginas/dados-jogo.json`. Se o jogo for rebalanceado, [regenere os dados](#dados-do-jogo).

Comparar pets e Dicas de pontos usam o personagem salvo na calculadora.

## 5. Backup dos dados

Tudo o que o jogador salva fica no `localStorage` do navegador. Em "Backup dos seus dados", na página inicial, ele exporta um arquivo `veldrass-backup-AAAA-MM-DD-HHMM.json` e importa em outro aparelho. Nada passa por servidor.

- Vão no arquivo: o personagem da calculadora, os builds salvos, os pets comparados, a forja, os alertas de boss e o contador do Boss Watch.
- A inscrição de notificações é do aparelho: o arquivo não a leva, e importar não inscreve nem cancela.
- O arquivo é conferido inteiro antes de gravar. O que ele traz substitui o que há no aparelho; o que não traz fica como está. Há um desfazer de um nível.
- **Ao criar uma chave nova no `localStorage`**, registre-a em `public/backup-core.js`: em `BK_CHAVES` (entra no backup, e `BK_VERSAO` aumenta) ou em `BK_FORA` (fica no aparelho). O teste falha se ela ficar fora das duas.

## 6. Publicação

### Site (Vercel)

O site é publicado na Vercel em https://veldrass-tools.vercel.app a partir da pasta `public/`; a função `api/time.js` vira `/api/time` automaticamente.
`vercel.json` acrescenta cabeçalhos de segurança e faz `/watch`, `/calculadora`, `/pets`, `/forja` e `/pontos` abrirem as páginas das ferramentas.
O workflow antigo do GitHub Pages foi removido: o Pages não tem `/api/time`, então o site publicado por ele não conseguia sincronizar o horário.

### Servidor de alertas (Cloudflare Worker)

É publicado à parte, seguindo o [`push/README.md`](push/README.md). O site aponta para ele em `PUSH_URL`, em `public/alerts.js`.
O Worker lê os horários do `bosses.js` do site publicado, então corrigir um horário só exige publicar o site.

### App e offline

Para instalar como app (PWA) é preciso HTTPS, como na Vercel. Qualquer página liga o cache offline, que guarda os arquivos do site todo, mas **não** mantém o JavaScript rodando em segundo plano: navegadores e celulares podem suspender abas e atrasar temporizadores. Para receber avisos com o site fechado, use a opção de Web Push dos alertas.

## 7. Créditos e aviso

Veldrass é de seus criadores; o uso do nome foi autorizado pelo dono do jogo, com link para o jogo no rodapé de todas as páginas.
