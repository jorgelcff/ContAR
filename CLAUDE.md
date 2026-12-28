# ContAR — contexto para trabalhar neste repositório

ContAR é uma plataforma no-code de WebAR para criar narradores virtuais 3D com
fala, lip sync e realidade aumentada. Nasceu como TCC do Jorge Freitas no
CIn/UFPE, aplicada à educação antirracista (artigo no SVR 2026).

**Proposta atual (mestrado):** adaptar o ContAR para apoiar o treino de
habilidades sociais de pessoas com autismo (TEA), com autoria acessível a
terapeutas e professores. O uso original continua valendo:
uma história pública ainda precisa funcionar para quem escaneia um QR code
sozinho, no celular, em outro idioma e em rede ruim.

Converse com o usuário em **português**. Ele valoriza evidência: meça antes de
afirmar que algo funciona, e diga com clareza quando uma hipótese foi descartada.

## Limites da pesquisa

- **Nenhum dado de criança real** até haver aprovação do Comitê de Ética (CEP) e
  definição de quem é o controlador dos dados. Testes só com dados fictícios.
- É ferramenta de apoio: não diagnostica, não dá nota e não é prontuário. O
  painel não mostra tempo de resposta, ranking nem comparação entre crianças.
- Os números das histórias interativas (3 opções, 20 s para repetir, espera sem
  limite) são **decisões de projeto a validar com especialistas**, não achados
  da literatura. Ficam em `frontend/src/utils/interactionRules.js`.
- Previsibilidade vem primeiro: nada de som, movimento ou avanço inesperado,
  nem de "certo/errado" nas escolhas.
- **Registro de pesquisa: `docs/registro-de-pesquisa.md`.** Atualize-o no mesmo PR
  de **toda** entrega: decisões com motivo e base, referências com o quanto foi
  lido, medições com aparelho, commit e data, e o que não foi testado. É a base
  dos artigos. O repositório é **público**: nada de dado de pessoa, ideia de
  artigo não publicada ou conversa com a orientação.

## Estrutura

- `frontend/` — React 19, Vite, Tailwind v4, Zustand, react-i18next, three.js
  r183, @pixiv/three-vrm. Build servido por nginx (`frontend/nginx.conf`).
- `backend/` — Node, Express 5, Mongoose. Uploads vão para o **Cloudinary**; sem
  as chaves, caem no disco local.
- `e2e/` — Playwright. `playwright.config.js` na raiz.
- `docs/` — `registro-de-pesquisa.md` e os desenhos `historias-interativas.md`,
  `mediacao.md` e `sessoes-lgpd.md`. Identidade visual em `brand.md`.

## Rodar

```bash
docker compose up -d          # frontend :5173, backend :3001, mongo :27017
npm run dev                   # backend + frontend sem Docker (raiz)
npm test --prefix frontend    # vitest (unitários)
npm test --prefix backend
npm run lint --prefix frontend
npm run build --prefix frontend
npx playwright test           # e2e: sobe backend com Mongo em memória e
                              # frontend nas portas 3101/5273 — nunca toca produção
```

- `frontend/.env` (fora do git) aponta `VITE_API_BASE_URL` para **produção**.
  `frontend/.env.development` sobrescreve isso para o backend local em
  `npm run dev`. Para apontar o dev para produção de propósito, use
  `frontend/.env.development.local`.
- Os `.env` (backend e frontend) têm chaves reais (Azure, OpenAI, Cloudinary,
  SMTP). Nunca commitar; passar entre máquinas por fora do git.
- Contas e dados do usuário em produção são **reais** — não apagar.

## Deploy

- Produção: https://contar.app.br, numa VPS da Hostinger com Docker e Caddy
  (`docker-compose.prod.yml`, `Caddyfile`) e MongoDB Atlas.
- **Todo push na `main` publica em produção.** Trabalhe em branch; push na
  `main`, merge e deploy só quando o Jorge pedir.
- O Render é a hospedagem antiga. `keep-awake.yml` e as URLs `onrender.com` que
  sobraram no repositório são dela.

## Armadilhas já pagas (Windows / Git Bash)

- Git Bash converte `/` em caminho do Windows: use `MSYS_NO_PATHCONV=1` ao
  passar `VITE_BASE_PATH=/` e afins.
- Heredoc com acento ou crase quebra: escreva scripts em arquivo e rode.
  Cuidado com `\b` virando byte de controle em regex gerada por script.
- Vários arquivos usam **CRLF**: substituições por string precisam normalizar
  `\r\n` antes e restaurar depois.
- HTTPS a partir do Node nesta máquina precisa de `--use-system-ca`.
- `docker compose` pode parar sozinho quando o Docker Desktop fecha; confira
  `docker compose ps` antes de concluir que algo quebrou.
- Há várias worktrees (`git worktree list`), algumas com mudanças sem commit, e a
  `main` local pode estar atrasada. Parta de `origin/main` e não mexa no que não é seu.
- Sem GPU, o Chromium headless renderiza o 3D na CPU: cerca de 14 fps com um
  navegador e 6 com quatro em paralelo. Lentidão no e2e não prova defeito.

## Convenções

- **i18n**: `frontend/src/i18n.js`, quatro blocos (`en`, `pt`, `es`, `fr`).
  Toda chave nova vai nos quatro, com acentos corretos, em NFC. Um script que
  escreveu português sem acentos já chegou à página de privacidade.
  Exceção: os textos do criador (`am*`) ficam em `src/i18nMaker.js`, os do roteiro (`sc*`) em `src/i18nScript.js` e os do cenário e do rosto (`pl*`, `pr*`, `sp*`, `fc*`) em `src/i18nStage.js`, fora do pacote inicial, que tem limite de 700 KB.
- Lógica testável vai em `frontend/src/utils/*.js` com `*.test.js` ao lado.
- Comentários explicam **por quê** (o bug, a medição, o caso real), não o quê.
- Commits com corpo explicando causa e evidência.

## Mapa do que não é óbvio

- **Poses/animações**: `utils/posePresets.js` (presets, escolha de clipe),
  `controllers/AnimationController.js` (retarget, gestos procedurais do
  apresentador). Clipes do `public/animations/manifest.json` são baixados **sob
  demanda** por `utils/animationLibrary.js` — só a pose em uso, mais `idle`.
  Nome exato de preset vence palavra-chave (`"disagree"` contém `"agree"`).
- **Poses por código**: `utils/staticPoses.js` (onde vai cada mão, medido no corpo do personagem; `BEATS` diz como se move, sempre curto e com pausa).
  Quem as move é `_updateLiving` no `AnimationController`. A emoção no rosto está em `utils/faceMood.js` (qual pose tem qual, e `FACES`, o que o autor escolhe à parte em `avatar.face`; o servidor repete em `backend/utils/face.js`: mude os dois). `data-face` no palco diz ao e2e a emoção de cada um. Rostos só com visemas
  ganham sobrancelha e sorriso em `utils/syntheticMood.js`. A lista do editor é `utils/poseMenu.js`: pose nova entra lá, nos quatro idiomas (há teste).
- **Retarget** alinha a orientação dos corpos (`bodyFrame` em `utils/retarget.js`):
  o `run.glb` tem o personagem virado para −Z.
  `idle_calm.glb` (e o clipe próprio dos avatares do Avaturn) foi gravado virado 32° para o lado: `_squareStance` tira o giro médio de clipes de parado.
- **Lip sync**: há avatares com formas de boca (Avaturn T2, Streamoji, VALID) e sem
  (`default_model.glb`, Avaturn T1). Nos sem, a boca mexe por uma mandíbula sintética
  (`utils/syntheticJaw.js`), que acha a boca pelo perfil do rosto e lê vértices **através da skin** — obrigatório para modelos quantizados.
  O padrão é `default_avatar.glb` (visemas, 1,21 MB; `utils/defaultModel.js`): visitante sem conta,
  personagem 2 e RA sem avatar. Quem tem conta começa a cena sem avatar e escolhe entre seis
  personagens prontos (`utils/readyCharacters.js`: o padrão e cinco da VALID, nomeados pela roupa);
  `default_model.glb` fica, porque cenas antigas guardam o endereço dele.
- **Rocketbox**: 12 personagens prontos (trabalho e crianças) em `public/characters/rocketbox/`, listados em `utils/rocketbox.js` e gerados por
  `frontend/scripts/rocketbox.mjs` (só renomeia ossos e formas). Não servem de base para o criador. `utils/openArms.js` abre os braços de quem vem em A antes de
  tudo que lê a pose de descanso. Licenças em `public/licenses.txt`: fonte nova entra lá.
- **Boca som por som**: os tempos da Azure são guardados junto de cada gravação no campo
  `mouth` (`utils/mouthCues.js`; o servidor confere em `backend/utils/mouthTrack.js`: mude os
  dois). Áudio novo troca `mouth` junto, sempre. Sem ele, `utils/speechMouth.js` estima pelo
  texto. `AvatarActor.say()` põe o som no rosto (`utils/mouthShapes.js`), igual no 2D e nas RAs.
  `data-mouth` no palco diz ao e2e quem fala e que som. `/teste/boca` compara com o volume.
- **Personagens**: um arquivo, um endereço (`utils/modelUrl.js`, com as mesmas regras
  em `backend/utils/modelUrl.js`): nunca acrescente parâmetro para "forçar" recarga,
  porque cada endereço é um download novo. Todo arquivo entra por `adoptFile` em
  `LeftPanel.jsx`, que comprime (`utils/optimizeModel.js`; VRM fica como veio) e envia.
  O segundo personagem (`SecondCharacterPanel.jsx`) segue as mesmas regras.
  "Meus personagens" (`/api/characters`) junta o que foi guardado e o que as cenas usam.
  No celular, `utils/capTextures.js` reduz texturas a 1024 ao carregar.
- **Criar personagem** (`components/maker/CharacterMaker.jsx`, aberto pelo editor em `AvatarCreatorModal` e sozinho em `/teste/avatar`): corpo do MakeHuman (CC0).
  As escolhas ficam em `Character.look`, e por elas um personagem salvo se reabre (`hooks/useMadeCharacter.js`); `POST /api/characters/:id/replace` troca o antigo nas outras cenas daquela história.
  Enquanto está aberto, o palco do editor para de desenhar (`utils/stagePause.js`). O conteúdo do `LeftPanel` existe duas vezes no celular: diálogo pesado vai fora dele. Regras em `utils/human.js`; escolhas comuns em
  `utils/avatarMaker.js`; pessoas prontas, sorteio e leitura de rascunho em `utils/humanLooks.js`; desfazer e rascunho em `utils/makerLooks.js`;
  montagem e arquivo salvo em `utils/humanBuild.js`; pele em `utils/humanPaint.js`; o que se veste e segura em `utils/avatarBuild.js`.
  Nada de lista de trabalho em `userData` no arquivo salvo: `lookToFile` limpa, porque elas triplicavam o tamanho.
  Os dados em `public/characters/human` são gerados por `frontend/scripts/makehuman.py` e `hairFromValid.mjs`, a partir de fontes fora do repositório
  (`scripts/hair-areas/` marca onde está o cabelo de cada cabeça da VALID). O tronco da pele é sempre apagado: não o traga de volta.
  Cabelo, barba e sinais foram desenhados na imagem do rosto da VALID e chegam a este por `body.face`; por isso `isEar` e `isScalp` falam daquela imagem.
  Mechas sobre os cabelos curtos, e duas tranças em `utils/hairLocks.js` (`COMBS` diz como cada corte é penteado; `cap` em `HAIR_STYLES`, sobre o cabelo de quem).
  Cabelos `laid` (chanel a longo, rabo de cavalo, coque, trança única, calvície): modelos de artistas do MakeHuman, feitos para este corpo (`hair-*.bin`, lista `HAIRS` em `makehuman.py`), postos por `wearHair` em `humanBuild.js`.
  Ondulado, cacheado, crespo solto e meio preso saem deles por `utils/hairLaid.js` (`LAID`). Mechas longas feitas só por código foram descartadas: não volte a elas. Onde a cabeça é calva: `BARE`, igual em `makehuman.py`; mude os dois.
  Cada corte tem um `group` e diz em `adjusts` se aceita comprimento e volume.
  Black power, crespo curto e tranças são feitos por código em `utils/hairShapes.js`. As tranças seguem a superfície exata da cabeça (`headSurface`), e as
  divisões pintadas na pele (`rowParting`, `boxParting`) usam a mesma conta das tranças: mude as duas juntas.
  Saias em `utils/garments.js`, casaco e jaleco em `utils/coat.js`, véu e turbante em `utils/headwear.js`, cadeira, bengalas e prótese em `utils/aidShapes.js`,
  estampas em `utils/prints.js`, sinais e barbas em `utils/skinMarks.js`, cordão, sensor e bomba em `utils/wearables.js`. Miniaturas em
  `public/characters/parts` e `public/characters/human/{faces,people,parts}`: opção nova precisa da sua (há teste).
  A situação diante das 17 diretrizes de Zhang et al. está no registro: atualize a tabela ao mudar um recurso de deficiência.
- **Cadeira de rodas e bengalas**: o arquivo do personagem traz um nó `aid_wheelchair`, `aid_walker`, `aid_crutch`, `aid_cane` ou `aid_whitecane` (com `_right`, na mão direita); por ele, `utils/bodyAids.js`
  mantém o corpo sentado ou a mão na bengala depois de cada pose (última etapa de `AnimationController.update`). Não renomeie esses nós. Os dedos fecham por contato com o cabo (`utils/handGrip.js`), não por ângulos fixos.
- **Narração multilíngue**: `utils/narration.js`. Um idioma vale se tem texto
  **ou** áudio próprio; nunca empresta áudio nem texto de outro.
- **Player**: a lógica de reprodução é uma só para 2D e AR
  (`hooks/usePlayback.js`), com a interface em `components/player/`. As
  preferências de quem assiste ficam em `store/useViewerPrefs.js`.
- **Palco 3D**: `components/3d/SceneCanvas.jsx` liga as partes: luz, chão e enquadramento em `StagePicture.js`, boca em `NarratorMouth.js`, ossos da boca em `jawBones.js`,
  mandíbula feita e seu ajuste em `useSyntheticJaw.js`, arquivos em `avatarFiles.js`, foto da capa em `coverShot.js`, avisos em `StageNotices.jsx`, painéis do `?dev` em `RigPanel.jsx`.
- **Enquadramento** (`utils/stageFraming.js`): a imagem desce sob as marcas de cena e,
  numa pergunta, mostra os personagens da cintura para cima, acima das respostas. Com dois
  personagens que não cabem lado a lado, recua e desliza só o necessário (`fitAcross`).
  O enquadramento da cena (`shot`: cintura ou rosto, `SHOTS`; o servidor repete em `backend/utils/stageSet.js`) é um recorte da mesma imagem
  (`frameClose`), que acha a cabeça em `components/3d/CloseShot.js`. `data-shot` no palco diz ao e2e quando chegou. Não vale em RA nem na abertura.
  Zoom, giro e arrasto de quem olha: `components/3d/StageView.js` (limites, volta ao início, e a câmera sem o arrasto, com que o recorte é achado). O ajuste de ossos só existe com `?dev`.
- **Emoção e boca dividem o rosto**: quem escreve nas formas do rosto depois do `AvatarActor.update` precisa de `mood.lift()` antes e `mood.lay()` depois,
  senão apaga a emoção. `data-face` só diz a emoção que as formas mostram de verdade (`FaceMood.shown`).
- **Cenário e objetos**: `utils/stageSet.js` (listas, limites, lugares no palco; o servidor repete em `backend/utils/stageSet.js`: mude os dois),
  formas por código em `components/3d/stageShapes.js`, no palco por `StageSet.js`. Sem cenário é o padrão, e nada é gravado. O meio fica livre: em tela em pé
  os lados se aproximam (`fit`, há teste). Miniaturas em `public/stage`. Não aparece na capa nem na abertura. Em RA vão só os objetos (`ARDialogue.setProps`).
- **Nome de cena**: sempre por `utils/sceneLabel.js`, que não mostra id nem "Untitled Scene". O tutorial (`WalkthroughTour.jsx`) segue a ordem de criar uma história.
- **Editor**: a aba Personagens escolhe e posiciona os dois; a aba Fala só tem vozes e falas.
- **Editor no celular**: nas abas Personagens e Cena, o palco fica acima
  do painel (`sharesStage` em `LeftPanel.jsx`, 46dvh também em `EditorPage.jsx`: mude os dois).
- **Visualizador** (`pages/StoryViewerPage.jsx`): cena e áudio esperam o avatar
  da cena estar pronto (prontidão por URL); visitante sem o idioma da história
  escolhe "Ouvir em…" antes de começar.
- **Histórias interativas**: `docs/historias-interativas.md`. A história é um
  grafo; as regras ficam em `utils/storyGraph.js` e `utils/interactionRules.js`,
  e o servidor repete os limites em `backend/utils/storyGraph.js`: mude os dois.
  "Sim" e "não" são desenho nosso (`utils/ownPictograms.js`, `public/pictograms`): os do ARASAAC leem como certo e errado.
  Pictogramas ARASAAC são **CC BY-NC-SA** (sem uso comercial, crédito
  obrigatório); `ARASAAC_ENABLED=false` no servidor os desliga.
- **AR**: `pages/ARPage.jsx` (superfície/WebXR), `pages/ar/PseudoARScene.jsx`
  (AR Rápida, a opção para iPhone). A AR Rápida espera a primeira cena antes da
  câmera (`LoadNotice`, `utils/loadProgress.js`). Tamanho dos personagens em RA e distância em que a cena cabe na AR Rápida: `utils/arFraming.js`. AR de marcador desligado em `utils/features.js`.
- **Vozes**: `utils/ttsVoices.js`, gerado do catálogo real da Azure (região eastus). As de menino (`…:boy`, uma por idioma) são as de menina mais graves, feitas em `PITCHED` no `ttsController.js`: mude os dois. A queda é por voz, para todas chegarem à mesma altura.
  Uma voz na história toda: `utils/storyVoice.js` e `components/story/StoryVoiceDialog.jsx`. Gravação sem `mouth` é do autor e não se troca. A cena aberta muda pelo editor, as outras direto no servidor.
- **Mediação** (papéis, grupos, convites): `docs/mediacao.md`. O acesso é decidido
  em `backend/middleware/groupAccess.js`; rota nova precisa de uma linha em
  `test/groupPermissions.test.js`, que falha sem ela.
- **Sessões registradas** (LGPD, crianças): leia `docs/sessoes-lgpd.md` e
  `docs/mediacao.md` antes de mexer. Desligado sem `CONSENT_SECRET`. Só se grava
  numa sessão mediada: QR code de uso único (`backend/controllers/playController.js`),
  acesso só em memória (`frontend/src/utils/playAccess.js`), ajustes da criança
  por cima do aparelho sem gravar no `localStorage` (`store/useViewerPrefs.js`).
  O player avisa `store/useRecording.js`, que ignora tudo se não foi armado; o
  visitante comum nunca é registrado. Nenhum campo novo sem motivo no documento; mudar o
  termo (`backend/consent/terms.js`) é criar versão, nunca editar a publicada.
- **Autosave**: tenta de novo sozinho em erro passageiro; rascunho local em
  `utils/sceneDraft.js`.
  A história se salva à parte (`hooks/useStoryAutosave.js`, `utils/storyDraft.js`): só em rascunho e só depois
  que o servidor respondeu; a publicada espera o botão.
- **Roteiro com IA** (protótipo, desligado sem `STORY_SCRIPT_ENABLED=true`): regras e limites em
  `backend/utils/storyScript.js`, tela em `components/story/StoryScriptDialog.jsx`, textos em `src/i18nScript.js`.
  A revisão é o fluxograma, com os textos editáveis nas caixas; `changedParts` marca o que a IA mudou a pedido. O autor revisa antes de criar; o texto digitado não é guardado nem vai para o log.
- **Histórias prontas** (modelos): cenas em `utils/storyTemplates.js`, textos nos quatro idiomas em `utils/storyTemplateTexts.js`, na mesma tela do roteiro (`from="templates"`), sem IA.
  Modelo com `other` é conversa: o texto da cena vira lista de falas (`lines`), e entre aspas fica o que um diz ao outro.
  O rosto de quem conta muda só na abertura (`felt`). As cenas das respostas têm a mesma aparência, para nenhuma parecer a certa (há teste). A voz inicial de cada personagem pronto está em `utils/characterVoice.js`; a escolhida fica em `voices[0]` da cena.
- **Diálogo** (dois personagens em turnos): `docs/historias-interativas.md`,
  seção 5. Um personagem é um `components/3d/AvatarActor.js`; o segundo e os
  turnos ficam em `components/3d/DialogueStage.js` (2D) e `ARDialogue` em
  `pages/ar/arShared.jsx` (as duas RAs). `usePlayback` devolve `focus` (quem tem
  a palavra, pausado também) e `speaker` (só tocando, para a boca). O servidor
  valida em `backend/utils/dialogue.js` e o grava inteiro a cada save: o editor
  manda sempre `avatar2`/`dialogue`, senão o autosave os apaga.
  Uma fala pode ter `face`: `facesAt` (`utils/dialogue.js`) diz o rosto de cada um a cada fala, e só o rosto muda, sem recomeçar a pose.
  `DIALOGUE_ENABLED=false` desliga sem rebuild; `/teste/fps` mede o aparelho.

## Estado em 2026-12-24

Base: `origin/main` em `fe13a5b`. Para o que mudou depois, use `git log`.

- **Pronto:** player com preferências, sessões com consentimento, grupos e
  mediação, sessão mediada por QR code, histórias interativas (parte 1),
  dois personagens em turnos (parte 2).
- **Falta medir:** dois personagens num Android intermediário, em `/teste/fps`; meta de
  pelo menos 30 fps (o iPhone 13 fez 60 em 25/12). Se não alcançar, `DIALOGUE_ENABLED=false`.
- **Só proposta, não implementar sem pedido:** biblioteca própria de avatares
  inclusivos, com licença e crédito.
- **Não decida sozinho:** pergunta de pesquisa, CEP, controlador dos dados e
  qualquer medida de desempenho.
- **Pendências técnicas:** teste em celular real das histórias interativas e da
  sessão mediada; confirmar se o email de verificação sai na hospedagem atual (o
  Render bloqueava SMTP; o código aceita `SMTP_PORT=465` ou `RESEND_API_KEY`);
  lip sync real depende de avatares com formas de boca; em `components/3d/SceneCanvas.jsx`
  (~1.200 linhas) o carregamento do personagem ainda cabe num arquivo próprio.
