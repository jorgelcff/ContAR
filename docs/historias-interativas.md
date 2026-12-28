# Histórias interativas: escolhas e diálogo

Etapa A aprovada em 2026-12-23, com as decisões da seção 9 e os ajustes de consentimento, versão, tempo de resposta e previsibilidade (seções 3, 7 e 2).

## 1. Em resumo

- Uma história passa a ser um **grafo**: cada cena é um nó, e cada escolha da criança é uma seta para a cena seguinte.
- As histórias de hoje continuam **lineares** e não mudam: mesmos links, mesmas cenas, mesmo player. A linearidade é o caso em que cada cena tem uma única seta, para a próxima da lista.
- Três formas de interagir: **tocar** no personagem, **escolher** entre 2 ou 3 pictogramas e responder **sim ou não**. Também está definido o que acontece quando a criança **não responde**.
- Uma cena pode ter **até dois personagens**, que falam em turnos. Quem fala se mexe e mexe a boca; o outro fica em pose de escuta.
- Nada de acerto e erro: **toda resposta leva a algum lugar**, e o retorno é sempre positivo ou neutro.
- As escolhas entram na sessão gravada **só para quem aceitou a versão nova do termo**, que as menciona. O mediador vê o caminho que a criança fez, **sem nota nem tempo de resposta**.

### Por que estas regras

As revisões sobre RA para crianças e adolescentes com TEA encontram resultados promissores, mas **preliminares** (Berenguer et al., 2020; revisão do *J. Autism Dev. Disord.*, 2024). Elas não fixam número de opções nem tempos.

Por isso **o máximo de 3 opções, a repetição da pergunta após 20 s e a espera sem limite são decisões de projeto deste trabalho, a validar com especialistas**, não resultados de estudos. A literatura consultada não sustenta números exatos: o guia de prática do Choice Board fala em quadros de 2 a 8 opções, conforme a criança. Os valores ficam como **padrões ajustáveis num lugar só do código** (`utils/interactionRules.js`): 3 opções no máximo, 20 s de repetição, nenhum limite de espera. Se a validação com especialistas ou o estudo do TCC indicar outra coisa, muda-se ali.

## 2. A história como grafo

### Modelo

Hoje `Story.scenes` é uma lista ordenada de entradas `{ sceneId, order, transitionText, durationSeconds, advanceOn, markerUrl }`, e a mesma cena pode aparecer duas vezes. Cada entrada passa a ser um **nó**:

```js
// Story
flow: 'linear' | 'branching'      // calculado pelo servidor ao salvar
version: 3                        // sobe a cada vez que a história é salva
retiredOptions: [...]             // seção 7: o que as opções eram antes de mudar

// cada entrada de scenes, além do que já tem
nodeId: 'k3f9a2'                  // curto, único na história, nunca reaproveitado
interaction: {
  kind: 'none' | 'tap' | 'choice' | 'yesno',   // padrão 'none'
  next: '<nodeId>' | 'end' | '',  // para 'none' e 'tap'; '' = a seguinte na ordem
  prompt: { pt: { text, audioUrl }, ... },     // a pergunta; vazia = a própria narração
  options: [                      // 'choice': 2 ou 3; 'yesno': exatamente 2
    { optionId, label: { pt: { text, audioUrl }, ... },
      pictogram: { source: 'arasaac' | 'upload', ref, url, license, credit },
      next: '<nodeId>' | 'end' }
  ],
  defaultOption: ''               // seção 3.4; vazio = desligada
}
```

- **O início é sempre a primeira cena da lista.** Assim não há um campo a mais para ficar inconsistente.
- **Por que `nodeId` e não a posição na lista:** a posição muda quando o autor reordena, e uma escolha apontando para "a terceira" passaria a apontar para outra cena. O `sceneId` também não serve, porque a mesma cena pode estar em dois lugares do grafo.
- **`'end'`** é um fim explícito. Uma história pode ter vários fins.
- **Ciclos** são permitidos, por exemplo "quer ouvir de novo?" voltando a uma cena anterior, desde que toda cena consiga chegar a um fim (seção 6).
- **Limites**, validados no servidor: até 3 opções, até 60 nós por história (hoje não há limite; o número é para o mapa caber na tela), texto de opção até 60 caracteres.
- **A ordem das opções é a do autor**, sempre, sem sorteio. Elas ocupam sempre as mesmas posições, numa linha, também em tela estreita: os cartões encolhem em vez de empilhar. Mudar de lugar entre uma visita e outra quebraria a previsibilidade.

### Pictogramas

Cada pictograma guarda **de onde veio e sob que licença**, e o crédito aparece no player, junto às opções:
- **ARASAAC:** guarda o número do pictograma, a licença e o crédito, preenchidos pelo servidor, não pelo navegador. Conferido em 2026-12-23 nos [termos de uso do site principal](https://arasaac.org/terms-of-use):
  - a licença é **Creative Commons BY-NC-SA**. O site não diz a versão, e o ContAR guarda "CC BY-NC-SA", sem inventar uma;
  - uso só **sem fins lucrativos**, citando a fonte e o autor. Obras derivadas mantêm a mesma licença;
  - o crédito é o texto que o site dá: "Pictograms author: Sergio Palao. Origin: ARASAAC (http://www.arasaac.org). License: CC (BY-NC-SA). Owner: Government of Aragon (Spain)", com a tradução equivalente nos outros idiomas;
  - o logo do ARASAAC só é exigido em sinalização de espaços públicos, que não é o caso do player.
- **Imagem enviada pelo autor:** guarda a licença e o crédito que o autor informa. O padrão é "Imagem do autor".
- **A imagem é sempre servida pelo ContAR**, nunca direto do servidor do ARASAAC. Ao escolher, o editor baixa o pictograma e o envia como uma imagem do autor. Assim o celular da criança não faz nenhum pedido ao ARASAAC, e a licença permite redistribuir com o crédito. A busca, no editor, consulta a API do ARASAAC a partir do navegador do autor.
- **Desligável:** com `ARASAAC_ENABLED=false` no servidor, o editor esconde a busca, o servidor recusa pictogramas novos do ARASAAC e o player mostra as opções que tinham um só com texto e áudio. É para o caso de o ContAR virar comercial, quando a licença não permitiria mais.

### Idiomas

Segue a regra de `utils/narration.js`: um idioma vale se tem texto **ou** áudio próprio, e nunca empresta de outro. Numa história com escolhas, uma pergunta sem tradução deixaria a criança diante de opções que ela não entende. Por isso **um idioma só é oferecido** se a narração de cada cena e o texto de cada opção existem nele. O editor mostra o que falta para cada idioma.

### Migração sem quebrar nada

- O link público é `/story/:storyId`, e nem `storyId` nem `sceneId` mudam.
- Uma história salva antes disso não tem `flow` e é lida como linear **sem precisar ser reescrita**.
- Um script idempotente (`backend/scripts/migrate-story-flow.js`) grava `flow: 'linear'` e um `nodeId` em cada entrada das histórias existentes. Roda primeiro com `--dry-run` e mostra quantas mudaria. Não apaga nem renomeia nada.
- Numa história linear, a próxima cena continua sendo a seguinte da lista, como hoje. A história vira `'branching'` sozinha quando uma cena ganha uma interação ou uma ligação explícita.
- **Testes de migração:** história antiga sem os campos novos toca igual; o script não altera nada numa segunda execução; os links públicos e as contagens (`views`, `completions`) continuam; o evento `scene` das sessões antigas continua apontando para a mesma entrada.
- **História publicada:** pode ser salva só se o grafo for válido. Uma história que ainda não foi publicada pode ser salva quebrada, enquanto o autor trabalha, mas não pode ser publicada.

**Risco:** um navegador com uma versão antiga do site em cache tocaria uma história ramificada como se fosse linear, mostrando todos os ramos em sequência. O site não tem service worker, então isso dura só até a página recarregar. Ainda assim, histórias ramificadas devem ser publicadas depois do deploy, não junto.

## 3. Tipos de interação

Em todos: a pergunta é feita **depois** da narração terminar, nunca por cima dela. As opções só aparecem quando a pergunta acaba, para não competir com ela.

### 3.1 Tocar no personagem
"Toque na Lia para ela abrir a porta." No 2D, a cena detecta o toque no modelo 3D, com uma folga em volta dele. Também conta um **botão grande**, "Tocar na Lia", para quem usa teclado, acionador ou leitor de tela, e para a RA, onde o personagem ocupa a tela e se move com o celular.

**Tocar em objetos** fica fora desta etapa: a cena só tem o personagem.

### 3.2 Escolher entre 2 ou 3 pictogramas
Cartões grandes, numa linha, cada um com **pictograma, texto e áudio**.
- O áudio da opção é gerado pela mesma síntese de voz da narração, no idioma e na voz da cena, quando o autor salva. Se não houver áudio (síntese indisponível), o player lê o texto com a voz do aparelho.
- **Nenhum áudio de opção toca sozinho.** Ele toca a pedido: um toque na opção ou no botão de ouvir dela, um de cada vez, e um novo pedido interrompe o anterior. Respeita o volume e o mudo do player: com o mudo ligado, nada toca e o texto continua na tela. A repetição de 3.4 repete só a pergunta, nunca as opções.
- **Segundo toque para confirmar:** o primeiro toque lê a opção em voz alta e a destaca; a escolha só vale com um segundo toque na mesma opção ou com o botão "É esta". É uma **preferência do player** (`confirmChoice`), que o mediador pode mudar por criança. O padrão segue o modo calmo: ligada nele e desligada fora dele.
- Teclado e acionador: as opções ficam em sequência de foco, setas mudam, Enter escolhe. O foco vai para a primeira opção.

### 3.3 Sim ou não
Um caso de 3.2 com duas opções fixas e pictogramas próprios. Sem vermelho e sem "X": "não" é uma resposta tão válida quanto "sim", e um X vermelho lê como erro.

### 3.4 Quando a criança não responde
**Nunca acontece nada negativo.**
- **Repetição da pergunta:** é uma preferência do player (`remindSeconds`): desligada, 10, 20 ou 40 s. O padrão é 20 s fora do modo calmo e desligada no modo calmo. O personagem repete a pergunta **uma vez**, e as opções fazem um pulso leve. Com `prefers-reduced-motion` ou modo calmo, não há pulso: só a repetição.
- **Opção padrão:** o autor pode marcar uma, para a história andar sozinha, como numa exposição. Vem **desligada**, é usada só depois de 60 s, e **nunca no modo calmo nem com o avanço manual**. Na sessão ela é gravada como **"sem resposta, seguiu automático"** (`default_used`), nunca como escolha da criança.
- Sem opção padrão, a história espera sem limite.
- O botão de pausa continua disponível. Pausar durante uma pergunta não conta como "não respondeu".

### 3.5 Retorno depois da escolha
- A opção escolhida fica destacada até a próxima cena. As outras somem sem animação de "errado".
- **Sem som de erro, sem tremer a tela, sem cor de alerta, sem pontos.** Se o autor quer uma pergunta com resposta certa ("qual é o azul?"), o editor sugere que a outra opção leve a uma cena neutra ("vamos olhar juntos?") que volta para a pergunta. Ele não oferece um modo "resposta errada".

## 4. O player

### Voltar respeitando o caminho
O player guarda a **pilha de cenas visitadas**. "Anterior" desempilha: volta à cena de onde a criança veio, não à anterior da lista. Voltar para antes de uma escolha refaz a pergunta.

### Quanto falta
- **"Cena 3 de até 5":** o 5 é a cena atual mais o **caminho mais longo** dela até um fim. Depois de uma escolha que encurta o caminho, a contagem diminui.
- **Se, a partir da cena atual, dá para chegar a um ciclo, mostra só "Cena 3":** com uma volta não existe um caminho mais longo.
- As miniaturas mostram o caminho já feito; tocar numa só vale para cenas já visitadas.
- O editor avisa quando os ramos de uma escolha diferem em mais de uma cena.

### Onde no código
- `hooks/usePlayback.js` é o player único dos três modos (2D, RA de superfície, RA Rápida). Passa a andar por nó, com a pilha. O índice continua existindo para as histórias lineares e para o evento `scene` das sessões.
- A lógica do grafo (próximo nó, caminho mais longo, ciclos, validação) vai em `utils/storyGraph.js`, sem React, com testes ao lado. O servidor tem a própria validação, com os mesmos casos de teste.
- A interface das perguntas é um componente novo ao lado de `PlayerPrompt.jsx`, que já cuida da espera entre cenas e do foco. Ele aparece por cima da cena no 2D e no overlay da RA.

## 5. Diálogo: dois personagens

### Modelo
```js
// Scene.content
avatar: { ... }                  // o personagem 0, como hoje
avatar2: { modelUrl, posePreset, transform, ... }   // opcional, o personagem 1
dialogue: [                      // opcional; se existir, substitui a narração
  { speaker: 0 | 1, face, line: { pt: { text, audioUrl, voice }, en: {...} } }   // face é opcional
]
```
- Até **2 personagens** por cena, validado no servidor.
- Cada fala tem o próprio áudio por idioma, sintetizado com a voz daquele personagem.
- **Uma cena sem `dialogue` funciona exatamente como hoje.**

### Turnos
- As falas tocam em sequência, uma de cada vez. A próxima começa quando o áudio da anterior acaba, com uma pausa curta (maior no modo calmo).
- **Quem fala** usa o gesto de fala, mexe a boca e tem o balão. O outro fica em **pose de escuta**: idle, virado para quem fala.
- O destaque de quem fala: o balão sai da cabeça dele, e um contorno ou luz suave o marca. Sem piscar, e sem animação com `prefers-reduced-motion`.
- **A expressão de uma fala** fica no rosto de quem a disse até a próxima fala dele. Uma fala sem expressão volta à da cena.
- Pausar, voltar e o ritmo da fala valem para o diálogo inteiro.

### Lip sync
A boca segue os sons da fala (`utils/speechMouth.js`), com as formas que o rosto tiver; num avatar sem formas de boca, mexe por uma **mandíbula sintética** (`utils/syntheticJaw.js`). Como as falas são em turnos, só um áudio toca por vez: os sons vão para a boca **de quem fala**, e a do outro fica fechada.

### Impacto no SceneCanvas
`components/3d/SceneCanvas.jsx` tem ~2.400 linhas e guarda **um** avatar (`avatarRef`). Antes do segundo personagem, extrai-se um `AvatarActor` (carregar, posar, gesto de fala, lip sync, descartar), usado duas vezes. As duas RAs passam a usá-lo também.

### Desempenho no celular
O modelo padrão tem 0,66 MB comprimido; um segundo modelo diferente dobra download e memória. Por decisão do autor (sem teste com crianças por agora), o PR 2 foi feito inteiro, **sem parar na medição**, e a medição ficou para o celular:
- a página **`/teste/fps`**, fora do menu, mede o aparelho com um e com dois personagens (média, pior segundo e quadro mais longo) e diz se dois seguram 30 quadros por segundo;
- se não segurarem, **`DIALOGUE_ENABLED=false`** no `.env` do servidor desliga o diálogo sem rebuild: o segundo personagem não carrega e o primeiro diz todas as falas. As histórias continuam funcionando.

No Chromium headless desta máquina (SwiftShader, sem GPU), a página deu 12,3 qps com um e 7,8 com dois. Isso não diz nada sobre um celular; só que a medição roda.

## 6. O editor do autor

- Na lista de cenas da história, "Escolhas e mapa" abre um painel com:
  - em cada cena: o tipo de interação, a pergunta, as opções (pictograma, texto em cada idioma, para onde vai) e a opção padrão;
  - o **mapa da história**: caixas por cena, por nível a partir da primeira, com as saídas de cada uma. Tocar numa caixa abre a cena.
- **Validação** (no editor, ao vivo, e no servidor, ao publicar):
  - toda cena é alcançável a partir da primeira;
  - de toda cena se chega a um fim. É isso que garante que um ciclo não prende a criança;
  - nenhuma opção aponta para uma cena que não existe;
  - 2 a 3 opções (exatamente 2 no sim/não), cada uma com pictograma e texto.

  O editor diz qual cena e por quê.
- **Pictogramas:** busca no ARASAAC (quando ligado) ou envio de imagem, com licença e crédito.

## 7. Sessões e o mediador

### Consentimento
As escolhas são um dado novo, então o termo ganha **versões novas: 1.1 (individual) e 2.1 (grupo)**. Elas acrescentam ao que é registrado "nas histórias com perguntas, o que a criança escolheu ou tocou, e em que momento". A pergunta à criança também passa a mencionar as escolhas.
- Uma sessão só grava eventos de interação se o consentimento dela for 1.1 ou 2.1. O servidor diz isso ao abrir a sessão, e o player nem envia esses eventos. Se um navegador os enviar mesmo assim, o servidor recusa.
- Quem aceitou só a versão anterior continua com os eventos de antes, sem nada mudar. Aceitar a nova é uma autorização nova: não é renovação automática.

### Eventos novos

| Evento | Dados |
|---|---|
| `interaction_shown` | `node`, `kind`, quantidade de opções |
| `option_heard` | `node`, `optionId`: tocou para ouvir, sem escolher |
| `option_chosen` | `node`, `optionId` |
| `character_tapped` | `node` |
| `reminded` | `node`: a repetição da pergunta tocou |
| `default_used` | `node`, `optionId`: **sem resposta, seguiu automático** |

- Os eventos existentes ganham `node`, além do `scene` (posição), que continua para as histórias lineares.
- **Guarda-se o `optionId`, não o texto da opção.** O texto pode ter o nome da criança ou de alguém da família.

### Versão da história
A sessão grava a **versão da história** em que começou (`storyVersion`). Se depois o autor muda o texto, o pictograma ou o destino de uma opção, ou a apaga, o servidor guarda como ela era (`retiredOptions`: a definição e até que versão valeu).
- O painel mostra cada escolha **como ela era quando a criança escolheu**.
- Se a opção mudou depois, aparece com a nota "(alterada depois)"; se foi apagada, "(removida da história)".
- Se não há registro de como era, por exemplo de uma sessão anterior a este recurso, aparece "opção que não existe mais", sem inventar um texto.

### Tempo de resposta
**Pode ser deduzido**, mesmo sem aparecer no painel: os eventos guardam os segundos desde o início da sessão, então a diferença entre `interaction_shown` e `option_chosen` dá quanto a criança levou. Isso vale para quem baixa a exportação (CSV ou JSON) e para quem lê o banco. O painel **não calcula nem mostra**, pela mesma regra do "Progresso" de hoje: uma demora pode ser dificuldade, interesse ou a campainha. O termo novo diz "em que momento" justamente para não esconder isso do responsável.

### O que o mediador vê
No painel da criança, por história:
- **o caminho da última sessão**: as cenas na ordem, com o pictograma e o texto de cada escolha;
- **quantas vezes cada opção foi escolhida**, por exemplo "praia: 3 de 4 sessões". É descrição, sem "preferência" nem interpretação; "sem resposta, seguiu automático" é contado à parte;
- se a criança tocou o personagem quando pedido: "tocou" ou "seguiu sem tocar", nunca como acerto.

**Sem nota, sem tempo de resposta, sem comparação entre crianças.** O resumo do grupo, como já é, só aparece com 5 crianças ou mais.

A coleta continua desligada em produção até a decisão sobre o controlador dos dados (pendente desde `mediacao.md`).

## 8. Riscos

- **Uma escolha que expõe a criança.** Num grupo, "com quem você mora?" grava uma resposta sensível. O editor avisa, ao criar uma pergunta, que as escolhas podem ser registradas.
- **Custo de voz.** Cada opção é um áudio por idioma. Gera-se ao salvar, só o que mudou.
- **Ramos não testados pelo autor.** O mapa e a validação ajudam.
- **SceneCanvas.** A etapa 5 depende da extração do `AvatarActor`.

## 9. Decisões tomadas

1. **Pictogramas:** ARASAAC e imagem do autor, com origem, licença e crédito guardados e mostrados; ARASAAC desligável por configuração.
2. **Segundo toque:** preferência do player que o mediador pode mudar por criança; ligado por padrão só no modo calmo.
3. **Opção padrão:** existe, desligada de início, nunca no modo calmo nem com avanço manual, e gravada como "sem resposta, seguiu automático".
4. **Tocar em objetos:** fora desta etapa.
5. **Progresso:** "Cena 3 de até 5" pelo caminho mais longo a partir da cena atual; com ciclo alcançável, só "Cena 3".

## 10. Entrega

No ramo `feat/historias-interativas`, um commit por etapa. **Nada vai direto para a `main`.**

**PR 1**, para testar no celular:
1. Modelo de dados, migração, versão da história, pictogramas, termo 1.1 e 2.1, testes de modelo, permissões e migração.
2. Player: `utils/storyGraph.js`, `usePlayback` por nó, pilha para voltar, "de até".
3. Interações no 2D e nas duas RAs, com as preferências novas e `prefers-reduced-motion`.
4. Editor: escolhas, ligações, mapa, validação.
5. Eventos na sessão e o resumo no painel do mediador.

Os textos novos entram nos 4 idiomas no commit que os cria.

### O que o PR 1 fez, onde difere do plano
- **Voz das perguntas e opções:** a cena não guarda a voz com que a narração foi gerada (ela é escolhida a cada geração, em `AudioPanel`). Por isso o áudio da pergunta e das opções sai na voz padrão de cada idioma (`defaultVoiceFor`), gerado ao salvar a história, no máximo 40 por vez. O que falhar é lido pela voz do aparelho no player.
- **O personagem não fala a pergunta:** ela toca por um áudio próprio (`utils/cueVoice.js`), sem lip sync. O autor que quiser a boca mexendo pode terminar a narração da cena com a pergunta.
- **Toque no personagem:** no 2D, pela caixa do avatar projetada na tela mais uma folga (`utils/avatarHit.js`), e só conta toque que não arrastou. Na RA, só o botão grande.
- **As duas RAs** recebem a pergunta pelo `StoryOverlay` de `pages/ar/arShared.jsx`; o `PseudoARScene.jsx` não foi alterado.
- **Busca no ARASAAC** passa pelo servidor (`GET /api/pictograms/search`), e a cópia também (`POST /api/media/pictogram/arasaac`). As prévias da busca vêm do próprio ARASAAC, no navegador do autor; a criança só recebe a cópia do ContAR.
- **Resumo das escolhas:** aparece no painel da criança do mediador (`ChildPage`). A página do responsável mostra os eventos novos na linha do tempo, mas não o resumo.
- **Preferências novas no perfil da criança:** ficam guardadas e entram nos eventos de configuração, mas só são aplicadas no aparelho da criança quando existir a sessão mediada por QR.
- **Migração:** histórias sem `flow` tocam como lineares, sem precisar dela. O script `backend/scripts/migrate-story-flow.js` (com `--dry-run`) só preenche `flow` e os `nodeId`.

**PR 2:** dois personagens, no ramo `feat/dois-personagens`, um commit por passo: `AvatarActor`; modelo e servidor; player 2D e as duas RAs; editor; página de quadros por segundo; testes e documentação.

### O que o PR 2 fez, onde difere do plano
- **`AvatarActor`** (`components/3d/AvatarActor.js`) carrega, posa, gesticula, mexe a boca e vira a cabeça de um personagem. O editor, o visualizador e as duas RAs usam o mesmo; a RA reaproveita a mandíbula sintética do ator em vez de criar outra.
- **Servidor** (`backend/utils/dialogue.js`): até 2 personagens (`avatar3` ou `characters` com mais de 2 são recusados), até 40 falas, `speaker` 0 ou 1 (1 só com `avatar2`), idiomas conhecidos, URLs http(s), vozes bem formadas. Cena sem diálogo é gravada como antes. O áudio de uma fala entra na limpeza de arquivos como o da narração. `GET /api/config` diz se o diálogo está ligado.
- **Turnos** (`hooks/usePlayback.js`): as falas do idioma do visitante tocam uma de cada vez, com o próprio áudio ou o tempo de leitura, e 0,4 s entre elas (1 s no modo calmo). Pausar segura a fala; voltar e tocar de novo começam da primeira. `focus` diz quem tem a palavra mesmo pausado; `speaker`, só tocando, comanda a boca.
- **Quem escuta** fica em idle e vira a cabeça para quem fala, no máximo 35°. Um **aro parado no chão** marca quem fala: sem piscar nem animação, então não há nada a desligar com `prefers-reduced-motion`. O visualizador e a AR Rápida põem o balão em quem fala; a **AR de superfície** mantém a legenda fixa da WebXR e marca quem fala só pelo aro.
- **A boca** do primeiro fica fechada enquanto o segundo fala: a análise do áudio ouve a voz de quem quer que seja a fala.
- **Na RA**, o segundo fica onde o editor o pôs em relação ao primeiro, na escala que a RA deu ao primeiro (`placeSecondInAR`).
- **A cena espera os dois modelos** antes de começar; um que falhe conta como pronto, como já valia para o primeiro.
- **Editor** (aba Fala, `components/ui/DialoguePanel.jsx`): segundo personagem (o mesmo modelo, o padrão, um enviado ou um endereço), pose, lugar, voz de cada um por idioma, falas com quem fala, ordem e "Gerar o áudio de N falas". Mudar as palavras de uma fala apaga o áudio antigo dela. O segundo começa com uma voz do outro gênero. "Reproduzir cena", dentro do editor, ainda toca só a narração: o diálogo se vê no visualizador.
- **`PseudoARScene.jsx`** foi alterado longe das linhas do trabalho sem commit da pasta `avaturn-threejs-home`; o patch daquele trabalho ainda aplica sobre este ramo.

**Depois do PR 1, em ramo separado:** a sessão mediada por QR code (parte 3 da mediação). É também ela que aplica, no aparelho da criança, as preferências que o mediador guarda no perfil, inclusive as duas novas.

## 11. Fontes

- Berenguer, C. et al. (2020). [Exploring the Impact of Augmented Reality in Children and Adolescents with Autism Spectrum Disorder: A Systematic Review](https://pmc.ncbi.nlm.nih.gov/articles/PMC7504463). *IJERPH* 17(17), 6143. Li o resumo.
- [Revisão sistemática sobre boas práticas de RA no apoio ao autismo](https://link.springer.com/10.1007/s10803-024-06709-4), de Yiannis Koumpouros, *Journal of Autism and Developmental Disorders*, 2024. Texto completo lido em 27/12/2026, sem as tabelas suplementares: não fala em número de opções nem em tempos de espera.
- [Designing Accessible Visual Programming Tools for Children with Autism Spectrum Condition](https://arxiv.org/pdf/1911.07624): entrevistas com 7 especialistas sobre ferramentas de **programação visual**, não sobre histórias ou RA. Entre outras coisas, falam em limitar as opções.
- [Choice Board](https://resources.leicestershire.gov.uk/sites/resource/files/field/pdf/2022/6/9/Choice-Board.pdf), guia de prática do Leicestershire County Council: quadros de escolha de 2 a 8 opções, conforme a criança.
- [Estudo da UCL com um robô](https://discovery.ucl.ac.uk/10146432/1/3468849.pdf), com 24 crianças autistas: **sem diferença significativa no engajamento** entre as condições; só o olhar se dispersou mais na condição menos previsível.
- [Termos de uso do ARASAAC](https://arasaac.org/terms-of-use), site principal, conferidos em 2026-12-23: licença CC BY-NC-SA, uso sem fins lucrativos, crédito obrigatório.
