# Registro de pesquisa

Decisões, referências e medições do ContAR, guardadas à medida que o trabalho acontece, para sustentar os artigos. **Toda entrega atualiza este arquivo no mesmo PR** (ver [Como manter](#como-manter)).

O repositório é público: ideias de artigo ainda não publicadas, conversas com a orientação e qualquer dado de pessoa ficam fora daqui.

## Proposta

O ContAR nasceu como plataforma no-code para criar narradores virtuais 3D em RA na web, aplicada à educação antirracista. A proposta de mestrado é adaptá-lo para apoiar o treino de habilidades sociais de pessoas com autismo (TEA), com autoria acessível a profissionais de saúde e educação.

- **Método proposto:** Design Science Research, com requisitos levantados com profissionais, adaptação do protótipo, avaliação com especialistas e, só depois da aprovação do Comitê de Ética em Pesquisa (CEP), um piloto.
- **O que ele não é:** ferramenta de diagnóstico, prontuário ou nota de desempenho.
- **Situação:** nenhum teste com pessoas com TEA foi feito e nenhum dado de criança foi coletado para esta pesquisa.

## Decisões

Nenhuma regra de interação abaixo é resultado de pesquisa: são decisões de projeto, **a validar com especialistas**. A coluna Base diz o que apoia cada uma.

| Data | Decisão | Motivo | Base |
|---|---|---|---|
| 24/12/2026 | Um endereço único por personagem; os VALID apontam para uma versão fixa | O navegador guarda arquivos pelo endereço, e o mesmo personagem era baixado de novo a cada escolha | Medição própria (abaixo) |
| 24/12/2026 | Comprimir o personagem no navegador de quem cria, uma vez, antes do envio | Cada visitante baixa o arquivo menor, e o servidor não ganha trabalho | Medição própria |
| 24/12/2026 | Guardar uma cópia comprimida do avatar criado no Avaturn, em vez de só o endereço dele | O arquivo fica menor, e a história não depende de outro serviço continuar no ar | Projeto; falta conferir os termos do Avaturn |
| 24/12/2026 | Não recomprimir arquivos VRM | A ferramenta descarta as extensões VRM, onde ficam as expressões e a licença do modelo | Leitura do formato |
| 24/12/2026 | Texturas de no máximo 1024 no celular, reduzidas ao carregar | Memória de vídeo, sobretudo com dois personagens em cena | Estimativa e teste em celular emulado |
| 24/12/2026 | "Meus personagens" é montado a partir das cenas, mais o que a pessoa guardou; tirar da lista não apaga o arquivo | Histórias antigas já aparecem, e outra cena pode usar o mesmo arquivo | Projeto |
| 24/12/2026 | Publicar dois personagens em turnos antes de medir num celular, com um modo de desligar no servidor | Ainda não haverá teste com crianças, e a página `/teste/fps` mede no aparelho | Projeto; desenho em `historias-interativas.md`, seção 5 |
| 24/12/2026 | Durante uma pergunta, enquadrar os personagens da cintura para cima, acima das respostas; a última fala só continua na tela se couber | No celular, as respostas cobriam os dois rostos | Projeto; visto na história de demonstração. Falta validar se tirar a última fala atrapalha a compreensão |
| 24/12/2026 | Na AR Rápida, carregar em duas partes: a primeira cena antes de abrir a câmera, com porcentagem, e a próxima durante a atual. Aviso parado, sem nada girando, e "Tentar de novo" | A câmera abria sem personagem e sem aviso, o que parecia travamento; baixar a história inteira antes faria esperar por cenas que talvez não sejam vistas | Projeto. Os 12 s até avisar que a internet pode estar lenta são um valor escolhido, a validar |
| 24/12/2026 | Escolher e ajustar o personagem 2 ocupa o menu lateral inteiro, com "Voltar"; as falas e as vozes ficam na aba Fala | Dentro do cartão, os controles não cabiam e os números saíam cortados; o rótulo "Frente ↔ trás" estava invertido em relação ao movimento | Projeto, a partir do uso do editor. Falta validar com terapeutas e professores |
| 24/12/2026 | Prova de conceito, fora do player: mover a boca som por som, com os visemas que a Azure manda junto da voz, usando as formas que cada rosto tiver (uma por som, ARKit, VALID) ou só a mandíbula | Hoje a RA e o segundo personagem abrem e fecham a boca só pelo volume, e em nenhum modo os lábios fecham de todo em p, b e m | Projeto; comparação em `/teste/boca`. Falta validar se a boca mais articulada ajuda ou distrai |
| 24/12/2026 | Guardar, junto de cada gravação e de cada idioma, quando cada som é dito, num texto curto (`X12B7A14`: som e centésimos de segundo) | A Azure manda esses tempos junto da voz, e eles se perdiam ao salvar. O texto curto pesa cerca de 3 caracteres por som, porque a cena inteira é baixada no celular | Projeto (`utils/mouthCues.js`) |
| 24/12/2026 | Mover a boca som por som no player, no segundo personagem e nas duas RAs. Em gravações antigas ou sem esses tempos, os sons são estimados pelo texto e distribuídos só pelos trechos em que há voz | Antes, o segundo personagem e a RA seguiam só o volume. Estimar mantém as histórias já publicadas funcionando sem gerar o áudio de novo | Projeto (`utils/speechMouth.js`). A estimativa acerta a ordem dos sons, não o instante; falta validar se a boca mais articulada ajuda ou distrai |
| 24/12/2026 | Novo avatar padrão (modo de experimentar sem conta, personagem 2 padrão e RA sem avatar escolhido): o narrador da página inicial (Avaturn T2, 15 visemas, olhos e dentes). O antigo continua no ar para as cenas que o usam | O antigo não tem formas de boca nem olhos. A escolha não acrescenta ninguém ao repositório, porque esse avatar já era público na página inicial | Pedido do autor do projeto. Falta conferir nos termos do Avaturn o uso como personagem padrão de outras pessoas |
| 25/12/2026 | Oferecer seis personagens prontos na cena nova e para o personagem 2, um toque cada: o padrão e cinco da VALID | Quem tem conta abria uma cena vazia e só encontrava ferramentas de criar avatar. Os nomes são da roupa, nunca da etnia, que é rótulo da biblioteca. A escolha dos seis é decisão de projeto, a validar com especialistas | Telas do editor em 360, 390 e 1366 px |
| 25/12/2026 | No celular, a prévia fica acima do painel ao escolher ou posicionar personagens, em vez de atrás dele | Só a cabeça ficava visível, e não dava para ver o efeito do ajuste | Telas em 360 e 390 px |
| 25/12/2026 | Com dois personagens que não cabem lado a lado, a imagem desliza e recua só o necessário, no editor e no player | Metade do personagem 2 ficava fora em tela estreita | Cálculo com testes, e telas em 360 e 390 px |
| 25/12/2026 | Trocar a animação de parado por uma mais calma (a do avatar padrão), e corrigir a transferência de movimento para esqueletos como o da VALID | A anterior deixava pernas e braços abertos, como em posição de luta. Vale também para histórias já publicadas | Comparação lado a lado com um VALID e o avatar padrão antigo |
| 25/12/2026 | Escolher e posicionar os dois personagens numa aba só, Personagens (antes Avatar); a aba Fala fica com vozes e falas | O personagem 2 era escolhido dentro da Fala, e isso confundiu quem usa. Substitui a decisão de 24/12 de abrir o personagem 2 por cima do menu | Uso do editor; ainda sem teste com terapeutas ou professores |
| 25/12/2026 | Abrir menos a boca dos personagens da VALID em A e O | Quase no peso máximo, a mandíbula descia até o pescoço, como num grito | Comparação em imagem parada dos seis personagens prontos |
| 24/12/2026 | Não testar com crianças por agora | Faltam o CEP e a definição do controlador dos dados | Ética e LGPD |
| 23/12/2026 | No máximo 3 opções por pergunta | Poucas escolhas por vez | Projeto; o guia Choice Board fala em 2 a 8 |
| 23/12/2026 | Repetir a pergunta uma vez após 20 s; no modo calmo, não repetir e esperar sem limite | Dar tempo sem pressionar | Projeto; nenhuma fonte lida fixa o tempo |
| 23/12/2026 | Opções sempre na mesma ordem e posição | Previsibilidade | Projeto; apoio indireto e fraco de um estudo com robô |
| 23/12/2026 | Pictograma, texto e áudio em cada opção; o áudio só toca a pedido | Mais de um canal, sem som inesperado | Entrevistas com 7 especialistas, em outro contexto |
| 23/12/2026 | Sem certo ou errado: nada de nota, som de erro, vermelho ou X no "não" | Toda resposta leva a algum lugar | Projeto |
| 23/12/2026 | Segundo toque para confirmar, ligado por padrão só no modo calmo | O primeiro toque lê a opção; o segundo escolhe | Projeto |
| 23/12/2026 | Opção automática desligada por padrão e gravada como automática | Não confundir silêncio com escolha | Projeto; qualidade do dado |
| 23/12/2026 | Pictogramas do ARASAAC ou do autor, com licença e crédito guardados | A licença do ARASAAC não permite uso comercial | Termos de uso |
| 23/12/2026 | Escolhas só são gravadas com o termo novo (1.1 ou 2.1), e pelo id da opção | É um dado novo, e o texto pode ter o nome da criança | LGPD |
| 23/12/2026 | A sessão guarda a versão da história | Editar a história não pode mudar o sentido de sessões antigas | Qualidade do dado |
| 21/12/2026 | Criança identificada por código sorteado; horário arredondado para a hora | Mínimo de dados | LGPD |
| 21/12/2026 | Papel de mediador dado pelo admin; responsável acessa por código, sem conta | Evitar que qualquer pessoa reúna dados de crianças | LGPD |
| 21/12/2026 | O painel não mostra nota, tempo de resposta nem comparação entre crianças | Uma pausa pode ser dificuldade, interesse ou a campainha tocando | Projeto |
| 21/12/2026 | Quem assiste controla ritmo, legenda, volume, modo calmo e avanço | Antes, só o autor decidia | Lições dos trabalhos relacionados |
| 25/12/2026 | Prova de conceito, fora do menu (`/teste/avatar`): criar um personagem a partir de cinco da VALID, mudando rosto, pele, cabelo, roupa e acessório, com a boca e as poses preservadas | Falar e atender às poses é a base. Os cinco têm o mesmo corpo de origem, então as partes se combinam por código, sem um programa de modelagem | Projeto. Falta validar com especialistas e pessoas autistas quais características oferecer |
| 25/12/2026 | Dez tons de pele da escala Monk, mostrados por número e aquecidos ao pintar; óculos e abafador de ruído como primeiros acessórios | Evitar três ou quatro tons e nomes para cor de pele. As cores da escala são de pele já iluminada: usadas direto na textura, as claras saíam brancas e as escuras, cinza | Escala lida pela página da Wikipédia (CC BY 4.0), não pelo artigo de Monk (2023). O ajuste das cores e a escolha dos acessórios são decisões de projeto |
| 25/12/2026 | Cabelos crespo curto, black power, tranças nagô e tranças soltas feitos por código do próprio ContAR, a partir do couro cabeludo de cada personagem; careca e os cabelos pintados passam a servir em qualquer cabeça | Os três cabelos que se podiam trocar eram longos ou médios e só de personagens femininas, uma falta que pesa num projeto que nasceu na educação antirracista. As coleções livres procuradas não puderam ser baixadas do ambiente de desenvolvimento; feitos por código, não dependem de licença de terceiros nem de download | Projeto. A forma e os nomes dos cabelos precisam ser avaliados por pessoas negras |
| 25/12/2026 | Tranças refeitas sobre a superfície real da cabeça, com as divisões desenhadas no couro cabeludo antes das tranças. As soltas partem do meio de seções em tijolo e se apoiam umas nas outras; as nagô começam na linha do cabelo e afinam no início | As anteriores seguiam uma forma aproximada da cabeça: flutuavam, passavam da linha do cabelo e mostravam uma faixa lisa na testa. O guia Code My Crown pede as divisões antes do cabelo e o padrão em tijolo; a Pixar orienta a trança nagô pela normal do couro cabeludo | Fontes lidas em parte, por resumo automático. Número de fileiras, tamanho das seções e comprimento são decisões de projeto, a avaliar por pessoas negras e trancistas |
| 25/12/2026 | Aparelho auditivo como acessório, e acessórios que se somam (óculos com aparelho) | Representar deficiência auditiva sem escolher entre ela e os óculos | Projeto; o modelo é genérico (atrás da orelha) e não foi visto por quem usa |
| 25/12/2026 | Quatro idades (criança, adolescente, adulto, pessoa idosa) e três tipos de corpo, feitos mudando o esqueleto e a superfície do mesmo corpo de origem | Só havia adultos de um tipo de corpo. As proporções da criança foram aproximadas das medidas de crianças de 8 anos; o rosto infantil muda por região, como nos estudos de crescimento facial. A mesma base mantém boca, poses e roupas. No corpo de criança o tronco é liso e o quadril, estreito | Medidas lidas em parte (tabela de referências). Os valores de cada tipo de corpo e os nomes ("mais magro", "médio", "mais gordo") são decisões de projeto a validar |
| 25/12/2026 | Roupas trocáveis entre os cinco personagens, e saia curta, saia longa, casaco e jaleco feitos por código sobre cada corpo | Roupa não fica presa a gênero nem a personagem, e serve em qualquer idade e tipo de corpo | Projeto |
| 25/12/2026 | Véu (hijab), turbante e lenço de cabeça, que cobrem o cabelo escolhido | Representar fé, cultura, saúde e gosto. O nome descreve a peça, sem dizer o motivo de quem usa | Projeto. Caimento e nomes precisam ser avaliados por quem usa |
| 25/12/2026 | Cadeira de rodas leve, sem apoio de braços e na medida do corpo; bengala de apoio; bengala branca; perna e braço protéticos. Ficam junto das outras escolhas de corpo, sem uma seção de deficiência, e a cor da cadeira e da bengala de apoio muda | Zhang et al. (CHI 2025) recomendam oferecer vários tipos de tecnologia assistiva, fiéis aos reais e personalizáveis, que não encubram o corpo, e espalhar as opções pelas categorias comuns; preferem a cadeira manual à de hospital, que a pessoa não controla sozinha | Fonte lida por resumo automático de cerca de cinco sextos do texto. Falta o que ela também recomenda: controles contínuos, adesivos, aparelhos motorizados, implante coclear e cão-guia |
| 25/12/2026 | O personagem fica sentado, ou com a mão na bengala, em todas as poses, no editor, no player e nas RAs. Sentado, os braços fazem os mesmos gestos, e as mãos que ficariam soltas descansam nas pernas | As poses foram gravadas por pessoas em pé, com as mãos livres. A capacidade de gesticular é a mesma para todos os personagens, como recomendam Zhang et al. A bengala vai com o pé oposto (Bradley e Hernandez, 2011) | A regra está em `utils/bodyAids.js`. "Andar" sentado ainda não gira as rodas |
| 25/12/2026 | O criador começa por dez pessoas prontas e bem diferentes, ou por "Surpreenda-me", em vez de cinco personagens parecidos. Tudo pode ser mudado depois | Escolher um corpo de origem era uma necessidade do código, não de quem cria. Fu et al. (CHI 2025) relatam crianças partindo de avatares prontos e ajustando | Fonte lida em parte. Quem são as dez pessoas é decisão de projeto, a validar com os grupos representados |
| 25/12/2026 | Rosto e silhueta viram escolhas separadas. São 14 rostos (nove novos, também da VALID), mostrados todos com o mesmo tom de pele, e a silhueta se chama "mais curva" ou "mais reta" | Qualquer rosto serve em qualquer corpo, pele, cabelo e roupa. O nome descreve a forma e não atribui gênero; o tom único evita que se escolha a cor da pele junto com o rosto sem perceber | Projeto. Os nomes precisam de validação |
| 25/12/2026 | "Surpreenda-me" sorteia cada característica sem olhar para as outras; recursos assistivos aparecem em cerca de um em cada cinco sorteios | Combinar rosto, pele, cabelo e roupa por grupo repetiria estereótipos | Projeto. A proporção é escolha nossa, não uma taxa da população |
| 25/12/2026 | Controles contínuos de peso, altura e ombros, e de olhos, nariz, boca, bochechas, mandíbula e queixo, com limites curtos. O sorteio só usa metade do caminho | Zhang et al. recomendam controles contínuos. Com limites maiores, vários controles no extremo formavam uma caricatura, o que seria ofensivo num projeto antirracista | Limites escolhidos por imagem, a validar |
| 25/12/2026 | Sete estampas desenhadas por código, com cor à escolha. Não há envio de imagem para a camiseta | Interesses ajudam a pessoa a se reconhecer. Sem envio, não entram marca, foto de criança nem conteúdo a moderar | Projeto |
| 25/12/2026 | Miniaturas no lugar de nomes, desfazer e refazer, e rascunho guardado sozinho só no navegador | Escolher pela imagem pede menos leitura; poder voltar atrás deixa experimentar sem medo de perder. O rascunho não vai para o servidor | Projeto; não testado com terapeutas nem professores |
| 25/12/2026 | Não criar avatar a partir de selfie | Significaria tratar foto de rosto, inclusive de crianças | Projeto, coerente com o limite de não coletar dados de criança |
| 25/12/2026 | Parado, o personagem fica de frente para quem assiste. Vale para todos, também nas histórias já publicadas | A animação de parado foi gravada com o corpo virado 32 graus para o lado. Nos personagens da VALID, as pernas e o peito viravam e o quadril não, e o corpo parecia torcido e inclinado. Só o giro médio é retirado; o balanço continua. Andar em círculo e dançar não mudam | Medido nos ossos; problema apontado no uso. Corrige um efeito da troca de animação de 25/12 |
| 25/12/2026 | A mão fecha na bengala pelo contato: cada junta dobra até o dedo encostar no cabo, e a grossura do cabo acompanha a mão. Na bengala branca, o cabo cruza a palma e o polegar fica ao longo dele | Com ângulos escolhidos a olho, o cabo ficava ao lado do punho, o polegar no ar, e a bengala branca atravessava o pulso | Projeto, conferido por imagem de vários ângulos. A pegada precisa ser vista por quem usa bengala |
| 25/12/2026 | Jaleco e casaco refeitos numa peça só, cortada reta e solta do corpo, com gola; o jaleco com lapelas, bolsos e botões | A versão anterior era o corpo inflado mais uma saia: tinha degrau na cintura, mostrava as dobras da camiseta e bordas serrilhadas | Projeto, a partir do uso |
| 25/12/2026 | Girar, aproximar e mover o personagem no criador com mouse e dedos, como no editor, e também com botões | Conferir o personagem de todos os lados. Os botões atendem quem usa teclado ou não faz o gesto de pinça | Projeto; não testado com leitor de tela nem celular real |
| 25/12/2026 | Mais dez rostos (24 no total) e oito cabelos da mesma biblioteca VALID, e dreads e puffs feitos por código (19 no total) | Pedido do autor: faltava variedade. Dos 35 personagens da biblioteca, vários repetem o rosto dentro do mesmo grupo; entraram os que se distinguem à vista, todos comparados num só tom de pele | Projeto; escolha feita a olho |
| 25/12/2026 | Nove sinais de pele, que podem ser somados: sardas, pintas, vitiligo, mancha de nascença, espinhas e cicatrizes (queimadura, bochecha, sobrancelha, fissura labial). Desenhados por código sobre qualquer rosto e tom, junto das escolhas de rosto e sem falar de saúde | Pedido do autor. Interpretação: "sinais" como marcas na pele. Não vieram de fotos de pessoas | Projeto; os desenhos e os nomes não foram vistos por quem tem essas marcas |
| 25/12/2026 | Quatro barbas, na cor do cabelo; não aparecem em criança | Diferenciam rostos que na biblioteca são parecidos | Projeto |
| 25/12/2026 | Implante coclear, óculos escuros, sensor de glicose, bomba de insulina e um olho voltado para dentro ou para fora | A conferência com as 17 diretrizes mostrou a falta: elas pedem ao menos cinco tipos de tecnologia assistiva, com mais de uma opção em cada, e partes do corpo assimétricas | Zhang et al., CHI 2025 |
| 25/12/2026 | Cordão de girassol e estampas de girassol e de infinito colorido, como roupa e sem explicar para que servem na tela | As diretrizes pedem símbolos para deficiências que não aparecem. O cordão de girassóis é símbolo nacional das deficiências ocultas no Brasil, de uso opcional | Zhang et al., CHI 2025; Lei 14.624/2023 |
| 25/12/2026 | O texto da licença MIT da VALID passa a acompanhar o site, em `licenses.txt`, com link nos créditos | A licença pede que o aviso de autoria e o texto acompanhem as cópias. O ContAR só mostrava o nome da biblioteca e "MIT" | LICENSE da VALID e do repositório das versões em glTF, lidas inteiras |
| 25/12/2026 | Proposta, **ainda não decidida**: biblioteca própria com o corpo e o rosto do MakeHuman (CC0), mantendo os cabelos, sinais e recursos já feitos no ContAR. O Rocketbox (MIT) só como profissionais prontos | A VALID se esgotou: rosto é escolha entre cabeças prontas e não há criança. No MakeHuman o rosto vem de medidas e há corpo de criança. Ele perde em cabelo e pele, por isso não substitui a VALID como está | Teste de 25/12 descrito nas medições |
| 25/12/2026 | **Decidido:** somar personagens prontos do Rocketbox, e não criar agora uma biblioteca própria sobre o MakeHuman | Escolha do autor, vendo o teste das duas fontes: rostos mais bem-acabados e pouco trabalho, ao custo de não trocar rosto, cabelo ou roupa | Teste de 25/12 descrito nas medições |
| 25/12/2026 | Entram 12 dos 115: oito pessoas com roupa de trabalho e as quatro crianças, em dois grupos com título. Os nomes descrevem a roupa, não a profissão nem a origem | Histórias sociais costumam ter médico, dentista, bombeiro. O mesmo jaleco serve a mais de uma profissão. Ficaram de fora policiais, militares e quem tem o rosto coberto. Oito é pouco para representar bem: entre os adultos escolhidos, três têm pele escura | Projeto; a escolha não foi vista por especialistas |
| 25/12/2026 | Avatar que vem com os braços em diagonal tem os braços abertos ao carregar, antes de qualquer movimento | Os movimentos contam a partir de braços na horizontal; sem isso os braços iam para trás do corpo. Vale para qualquer avatar enviado, menos VRM | Medido e visto em imagem |
| 25/12/2026 | Boca do Rocketbox com receita própria, mais fechada nas vogais | Com os pesos usados nos outros avatares, todo "a" parecia um grito | Ajustado à vista |
| 25/12/2026 | No celular, com a lista de personagens aberta, o balão de fala some e volta ao fechar a lista; para quem usa sem conta, o painel deixa de cobrir os pés do personagem | Em meia tela o balão saía cortado no topo, e ali se olha o personagem, não o texto. O painel cobria 64 pixels do palco | Visto no site em iPhone emulado; medido em três tamanhos de tela |
| 25/12/2026 | Construir o criador também sobre o corpo do MakeHuman e **comparar os dois lado a lado** na página de teste; manter **um só** no fim, ainda não decidido qual | O autor pediu a troca, e depois explicou que esperava somar, não trocar. Como ninguém usou o criador, dois corpos para sempre só dobrariam o trabalho; mas o atual só sai se o novo estiver à altura. A licença não pesa: VALID é MIT, MakeHuman é CC0 |
| 25/12/2026 | No corpo novo, idade em anos (5 a 85) com a estatura mediana de cada idade, e silhueta contínua em vez de duas | Uma criança deixa de ser um adulto reduzido, e não é preciso escolher entre dois corpos. São decisões de projeto, a validar com especialistas |
| 25/12/2026 | Os doze rostos novos aparecem por número e no mesmo tom de pele. As divisões por origem que existem nos dados do MakeHuman não são mostradas nem ligadas a um tom | O mesmo motivo do criador atual: não amarrar traço, pele e cabelo num estereótipo |
| 25/12/2026 | O tronco da textura de pele é apagado em todos os corpos, e o personagem está sempre vestido | As texturas de origem trazem desenho do corpo, e há crianças entre os personagens |
| 25/12/2026 | Refazer as poses feitas por código a partir do corpo de cada personagem (peito, queixo, comprimento do braço), com mãos que abrem e fecham | Os ângulos fixos falhavam: braços cruzados não cruzavam, a continência não chegava à testa, o punho não fechava. Vale também para histórias já publicadas | Comparação em imagem de 20 poses em 7 personagens |
| 25/12/2026 | Toda pose tem respiração e um leve balanço; acenar, bater palmas e outras têm um movimento curto seguido de pausa. No modo calmo fica só a respiração, menor | 14 poses ficavam imóveis, e "Aceno" não acenava. Movimento curto com pausa, e nunca contínuo, para não cansar nem assustar | Decisão de projeto, a validar com especialistas |
| 25/12/2026 | Poses de emoção e de conversa: alegria, tristeza, surpresa, raiva, preocupação, escutar, polegar para cima e bater palmas, com expressão no rosto | A proposta pede situações sociais, e havia uma só emoção, sem rosto. As expressões são desenho do projeto: **não foram validadas** e não se afirma que alguém as reconheça | Decisão de projeto. A escolha de quais emoções importam é de especialistas |
| 25/12/2026 | Falando, a boca da expressão cede: o sorriso cai a menos da metade e a boca aberta da surpresa some | Com o sorriso inteiro, os lábios não se encontravam em P, B e M | Teste automático e imagem |
| 25/12/2026 | No editor, as poses são agrupadas pelo que dizem (conversa, emoções, apresentação, movimento), e não por "animadas" e "estáticas" | Todas se movem agora, e os dois nomes, só em português, não ajudavam a achar um cumprimento | Projeto; falta observar quem usa |
| 25/12/2026 | **Decidido:** fica só o corpo do MakeHuman no criador; o da VALID sai dele. Os personagens prontos do editor e os já salvos não mudam | Escolha do autor. Idade em anos, proporção de criança e mais variação de corpo; um corpo só para manter. O criador deixa de baixar arquivos de outro site | Comparação em imagem das mesmas dez pessoas |
| 25/12/2026 | A pele tem o contraste igualado entre os tons, e a mesma cor de lábios em todos | Nas texturas de origem as peles escuras saíam manchadas e as claras, chapadas: o tom escolhido mudava a qualidade do rosto | Comparação em imagem |
| 25/12/2026 | Em repouso, a ponta de dentro da sobrancelha fica um pouco mais alta que nos dados de origem | Vários rostos pareciam bravos parados, o que atrapalha num material sobre emoções. É ajuste a olho, **não validado** | Decisão de projeto |
| 26/12/2026 | Prótese e ausência de membro têm lado escolhido (esquerdo, direito ou os dois), com ou sem prótese | Só existiam na perna direita e no braço esquerdo, limite do programa e não escolha; apontado pelo autor ao usar | Diretriz 1.2 de Zhang et al. |
| 26/12/2026 | Sem a perna e sem prótese, o personagem vem com muletas (ou cadeira, se são as duas); as muletas podem ser tiradas | Parado ou andando sem apoio, o corpo ficava no ar. É uma suposição do projeto, **a conferir com quem vive isso** | Decisão de projeto |
| 26/12/2026 | Gravidez como medida do corpo, para qualquer silhueta, só a partir de 18 anos | Representar mais pessoas sem ligar gravidez a um tipo de corpo; nunca numa criança ou adolescente | Decisão de projeto |
| 26/12/2026 | Tudo o que se põe e tira fica numa aba só, Acessórios, e uma lista mostra o que o personagem está usando, com um botão para tirar cada coisa | Os itens ficavam em quatro abas, e o autor não achava como tirar | Uso pelo autor; falta observar outras pessoas |
| 26/12/2026 | A cor de cabelo escolhida vale também para crespo, tranças e dreads | Não fazia nada neles: uma pessoa idosa de cabelo crespo não podia ter cabelo grisalho | Defeito encontrado na conferência |
| 26/12/2026 | Onze cabelos novos (39 no total): liso, ondulado, cacheado e crespo longos; chanel e liso no ombro; calvície parcial e cabelo ralo; coque alto, meio preso e trança única. Os cortes que permitem ganham controle de comprimento e de volume | Contados por tipo, os 28 eram onze curtos parecidos e só dois compridos, os dois lisos e nenhum abaixo do ombro; entre careca e cabelo cheio não havia nada, o que pesa nas pessoas idosas | Contagem da própria lista, a pedido do autor. Se a lista basta para as pessoas se reconhecerem, **só um teste com elas responde** |
| 26/12/2026 | Os cabelos aparecem um tipo por vez, com o nome embaixo; a escolha volta ao comprimento e volume do corte quando se troca de corte | Trinta e nove miniaturas de uma vez ficam longe de percorrer no celular; a miniatura mostra o corte como ele vem | Projeto, a validar com quem usa |
| 26/12/2026 | Os onze cabelos feitos por código em `ae99d41` foram refeitos. Chanel, liso no ombro, longo liso, coque e trança única, mais o rabo de cavalo, passam a ser modelos de artistas do MakeHuman, feitos para este corpo (CC0). Ondulado, cacheado, crespo solto e meio preso são derivados deles; calvície e cabelo ralo, do cabelo penteado para trás | O autor apontou que estavam muito estranhos. **Hipótese descartada:** que mechas longas geradas uma a uma por código bastassem. As contas (nada dentro da cabeça, peso, comprimento) passavam, e a aparência não | Uso pelo autor; guias de cabelo para jogos (ver Referências): camada cheia que dá o volume, fios no desenho, mechas soltas só na borda |
| 26/12/2026 | Mais sete cortes dos mesmos artistas (46 no total): curto jogado de lado, penteado para trás, chanel virado para dentro, chanel com risca de lado, repicado com franja, liso com franja reta, longo sobre os ombros | Estavam nos mesmos dados, prontos para este corpo | Projeto, a validar com quem usa |
| 26/12/2026 | Comprimento e volume só onde mudam algo: saíram da calvície, do coque alto e dos dois curtos novos; o longo sobre os ombros cresce no máximo 15% | Com pouco volume o cabelo entrava no couro cabeludo; mais comprido, o que cai no peito atravessava a camiseta | Conferência com os controles nos extremos |

### O criador diante das 17 diretrizes de Zhang et al.

Conferência feita pelos próprios autores do sistema, em 25/12/2026, a partir da leitura automática do artigo. Não envolve participantes e **não substitui** a avaliação por pessoas com deficiência.

| Diretriz | Situação | O que há e o que falta |
|---|---|---|
| 1.1 Corpo inteiro | Atende | |
| 1.2 Partes do corpo flexíveis | Em parte | Altura, peso, ombros, rosto, um olho assimétrico, gravidez, perna ou braço ausente, com ou sem prótese, à esquerda, à direita ou dos dois lados. Faltam orelhas assimétricas, mãos diferentes e outras alturas de amputação |
| 1.3 Avatares humanos por padrão | Atende | |
| 1.4 Avatares não humanos | Não atende | Escolha de projeto: o narrador precisa de rosto e boca humanos |
| 2.1 Comportamentos da deficiência, sob controle da pessoa | Não atende | Risco de caricatura; não fazer sem ouvir quem vive isso |
| 2.2 Expressões do rosto | Em parte | Oito expressões acompanham as poses, em qualquer personagem com formas de rosto. Ainda não se escolhe a expressão separada da pose |
| 2.3 Mesma capacidade para todos | Atende | Todos falam e fazem as mesmas poses |
| 3.1 Variedade de tecnologia assistiva | Atende | Mobilidade, prótese, visão, audição e saúde, duas ou mais em cada; muletas e andador desde 26/12/2026. Não há cão-guia nem cadeira motorizada |
| 3.2 Personalizar a tecnologia | Em parte | Cor da cadeira, do andador, das muletas e da bengala de apoio. Aparelho auditivo, implante, óculos e próteses têm cor fixa |
| 3.3 Desenho autêntico | Em parte | Feito por referência; ninguém que usa conferiu |
| 3.4 Interação com a tecnologia | Em parte | A mão segura a bengala, a branca varre o chão; muletas e andador são segurados com as duas mãos, e soltos quando a pose levanta a mão. A cadeira não anda e as rodas não giram |
| 3.5 Tamanho em relação ao corpo | Em parte | Segue o corpo sozinho, sem ajuste |
| 4.1 Símbolos | Atende | Cordão e estampa de girassol, infinito colorido. Faltam outros, como a bandeira do orgulho da deficiência |
| 4.2 Espaço em volta do avatar | Não atende | |
| 5.1 Dentro das categorias comuns | Atende | Sem uma seção de deficiência |
| 5.2 Controles contínuos | Atende | |
| 5.3 Ligar e desligar com facilidade | Em parte | Lista do que o personagem usa, com um botão para tirar cada item, e desfazer e refazer. Só no criador; não na história pronta |

Antes dos recursos e símbolos novos: 5 atendidas, 7 em parte e 5 não. Depois deles: 7, 6 e 4. Com as expressões nas poses (25/12/2026): 7, 7 e 3.

O desenho completo está em [historias-interativas.md](historias-interativas.md), [mediacao.md](mediacao.md) e [sessoes-lgpd.md](sessoes-lgpd.md).

## Referências

Várias foram lidas só em parte ou por extração automática. **Abra o original antes de citar.**

| Referência | O que sustenta | O que não sustenta |
|---|---|---|
| [Berenguer et al., 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7504463) | RA é promissora em TEA: 19 de 20 estudos relatam melhora | Eficácia comprovada: nenhum estudo foi classificado como forte |
| [Koumpouros, 2024, revisão de 49 estudos (2013 a 2023)](https://doi.org/10.1007/s10803-024-06709-4) | 38 dos 49 têm resultado positivo; 53,1% tratam de comunicação e habilidades sociais; professores e terapeutas sem programação precisam de ferramentas fáceis. Texto completo lido pelo assistente em 27/12/2026, sem as tabelas suplementares; falta a leitura do autor | Efeito causal: só um tinha grupo controle, e o próprio artigo chama a qualidade da evidência de baixa. Em 9 dos 49 o público era de desenvolvimento típico ou não foi informado. Não discute avatares nem histórias com escolhas. Ao citar porcentagens: algumas (76,9%, 26,9%, 9,6%, 38,5%) não correspondem a um número inteiro de 49 estudos, e a Discussão repete outras com valores diferentes dos Resultados |
| [Ferramentas visuais de programação](https://arxiv.org/pdf/1911.07624) | Poucas opções, ícone com texto, som opcional | Regras para histórias ou RA |
| [Choice Board](https://resources.leicestershire.gov.uk/sites/resource/files/field/pdf/2022/6/9/Choice-Board.pdf) | Oferecer escolhas por figura, de 2 a 8 conforme a criança | O limite de 3 |
| [Previsibilidade de um robô, UCL](https://discovery.ucl.ac.uk/10146432/1/3468849.pdf) | O olhar se dispersou mais na condição menos previsível (24 crianças) | Ganho de engajamento: não houve diferença significativa |
| [Vale da estranheza em crianças](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0206343) | O padrão não apareceu nas 26 crianças autistas do estudo | Escolha de estilo do narrador: eram imagens estáticas |
| [Code My Crown](https://www.unilever.com/files/code-my-crown-dove-unilever-guide.pdf), Dove e Open Source Afro Hair Library | Fazer as divisões antes do cabelo, seções em tijolo, tranças soltas iguais e de espessura constante, nagô que afina nas pontas. Lido em parte, por resumo automático | Medidas: não dá tamanho de seção nem de trança |
| [Space Rangers with Cornrows](https://graphics.pixar.com/library/Cornrows/paper.pdf), Ogunseitan, Pixar, SIGGRAPH Talks 2022 | A trança nagô é orientada pela normal do couro cabeludo para ficar rente a ele. Lido por resumo automático | Desenho das divisões, de que não trata |
| [More Than Killmonger Locs](https://par.nsf.gov/servlets/purl/10637184), Darke, Olander e Kim, SIGGRAPH Courses 2024 | Critica "falhas de careca no lugar das divisões" em jogos; divisão e linha do cabelo importam tanto quanto a trança. Lido em parte, por resumo automático | Preferências de quem usa o ContAR |
| [Termos do ARASAAC](https://arasaac.org/terms-of-use) | Licença CC BY-NC-SA e crédito obrigatório | Uso comercial |
| [Zhang et al., Inclusive Avatar Guidelines for People with Disabilities, CHI 2025](https://arxiv.org/abs/2502.09811) | 17 diretrizes para representar deficiência em avatares, a partir de 19 artigos, entrevistas com 60 pessoas com deficiência de 18 a 71 anos (cerca de 12% neurodivergentes) e avaliação por 10 profissionais. Lida por resumo automático, em duas partes | Preferências de crianças; que as escolhas do ContAR agradem a quem representam. O estudo trata de realidade virtual social |
| [Lei 14.624/2023](https://www2.camara.leg.br/legin/fed/lei/2023/lei-14624-17-julho-2023-794443-publicacaooriginal-168489-pl.html) | O cordão de fita com desenhos de girassóis como símbolo nacional de identificação de pessoas com deficiências ocultas, com uso opcional. Lida só por resultados de busca | Que as pessoas autistas queiram usá-lo ou vê-lo num personagem |
| [Mei, Mason e Quarles, How 3D Virtual Humans Built by Adolescents with ASD Affect Their 3D Interactions, ASSETS 2015](https://a11y-paradise.onrender.com/reviews/69c833467305f156f448c83e) | Adolescentes autistas que montaram o personagem do jogo acertaram mais (93% contra 86%) e escolheram jogar mais com ele; oito de dez o preferiram. As escolhas mais valorizadas foram idade, estampa da camiseta e forma do corpo. Lida só por uma resenha de terceiros, não pelo artigo | Efeito em habilidades sociais ou em meninas: foram 10 participantes, todos do sexo masculino, de 9 a 18 anos, num jogo de futebol |
| [Fu et al., Understanding Children's Avatar Making in Social Online Games, CHI 2025](https://arxiv.org/abs/2502.18705) | 48 crianças de 8 a 13 anos: partem de avatares prontos, que costumam achar simples demais, e voltam a um favorito. Recomenda pontos de partida mais variados. Lida por resumo automático | Crianças autistas; criadores fora de jogos comerciais |
| [Ajuda da Meta, criar um avatar](https://www.meta.com/help/connected-experiences/meta-avatars/create-or-edit-your-meta-avatar/) | Um criador comercial começa por selfie ou manualmente, e o modo manual começa pelo tom de pele. Lida por resumo automático | Que esse começo seja melhor |
| [Bradley e Hernandez, Geriatric Assistive Devices, 2011](https://www.aafp.org/pubs/afp/issues/2011/0815/p405.html) | Altura da bengala na dobra do punho, cotovelo entre 15 e 30 graus, no lado oposto ao da perna fraca. Lida por resumo automático | Uso por crianças; o personagem não é orientação de uso |
| [Weinberg et al., Acta Orthopaedica 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5385114) | Altura sentada em relação à altura, por idade: 0,00086 × idade² − 0,02190 × idade + 0,6525. Lida por resumo automático | População atual ou brasileira: são 290 crianças de Ohio medidas entre 1930 e 1942 |
| [Snyder et al., Universidade de Michigan, 1972](https://deepblue.lib.umich.edu/bitstream/handle/2027.42/28/19941.0001.001.pdf?sequence=2) | Medidas aos 8 anos: altura perto de 125 cm, sentada 66 cm, ombros 28 cm, cabeça 19 cm de comprimento. Lida por resumo automático | População brasileira; crianças com deficiência |
| Ramanathan e Chellappa, Modeling age progression in young faces | Que o rosto cresce em ritmos diferentes por região (medidas de Farkas). Lida por resumo automático | Os valores usados aqui, ajustados à vista |
| [MakeHuman](https://static.makehumancommunity.org/about/license.html) e [MPFB2](https://github.com/makehumancommunity/mpfb2) | Corpo, formas, texturas e esqueletos em CC0, sem crédito obrigatório; o código é GPL/AGPL e não foi usado. Licença lida; lista de pacotes lida | Pacotes extras em CC-BY, que pedem crédito; qualidade do rosto de criança segundo especialistas |
| [HumanForge](https://github.com/abdulrehman043/humanforge) | Que dá para fazer no navegador um criador sobre o MakeHuman. Código MIT, dados CC0. README e parte do código lidos | Crianças: só faz adultos. Projeto novo, sem histórico de manutenção |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) e [versão em glTF](https://github.com/ch-bas/rocketbox-threejs) | 115 pessoas prontas, MIT, com formas de boca. Licença lida; todas vistas em miniatura | Trocar rosto, cabelo ou roupa; variedade: a maioria dos adultos comuns é branca, e há 4 crianças |
| [Anny, Naver Labs](https://arxiv.org/abs/2511.03589) | Modelo de corpo de todas as idades feito sobre o MakeHuman. Só o resumo lido | Cabelo, roupa e textura |
| Referência de crescimento da OMS, 5 a 19 anos | Estatura mediana por idade, média entre meninas e meninos, usada para a altura das crianças. Valores transcritos sem reabrir a tabela oficial: conferir antes de citar | Crianças brasileiras em particular |
| [Curly hair, Thomas Sykutera](https://gamesartist.co.uk/curly-hair-character-breakdown-thomas-sykutera/); guia de cabelo para jogos do site 80.lv; Scheuermann, SIGGRAPH 2004 | Como se faz cabelo em tempo real: base opaca, camadas com falhas por cima, mechas finas na silhueta. Lidos em parte, por resumo automático | Cabelo crespo e cacheado têm pouco material; o que foi feito aqui foi ajustado à vista |
| [Escala de Norwood, Healthline](https://www.healthline.com/health/norwood-scale) | Por onde o cabelo recua: têmporas e topo primeiro, faixa nos lados e atrás no fim. Lida por resumo automático. É fonte de divulgação, não artigo | Queda de cabelo em mulheres, que segue outro desenho |
| Cabelos da comunidade do MakeHuman, por MargaretToigo, Cortu, RehmanPolanski, culturalibre e sonntag78 (makehumancommunity.org) | Modelos em CC0. Licença lida no pacote de onde vieram | A página de cada um não foi aberta |

As leis consultadas estão em [sessoes-lgpd.md](sessoes-lgpd.md#11-fontes).

**Leituras que faltam**

- [ ] Ler por inteiro as revisões de Berenguer e de Koumpouros
- [ ] Refazer a busca de trabalhos relacionados no Google Scholar e na SOL/SBC, guardando termos, datas e critérios

## Medições

| O que foi medido | Resultado | Condição |
|---|---|---|
| Tamanho do avatar padrão | De 2,5 MB para 0,66 MB | meshopt e WebP, 27/09/2026 |
| Avatar do Avaturn original, comprimido no envio | De 2,63 MB para 0,80 MB em 0,7 s, com os mesmos ossos e nomes | Chromium sem GPU num servidor, 24/12/2026, branch `feat/meus-personagens`; comparação visual por duas capturas |
| Segundo avatar do Avaturn, comprimido no envio | De 12,86 MB para 2,82 MB em 6,5 s, contando o envio | Chrome num computador, site publicado (`7a988ee`), 24/12/2026 |
| Avatar já comprimido com Draco | 3,20 MB, sem mudança: o otimizador não refaz esse formato | Mesma condição |
| Fala antiga na troca de cena | A primeira fala da cena anterior voltava à tela por até 2,4 s, enquanto a próxima carregava; corrigido | Chrome num computador, história de demonstração, 24/12/2026 |
| Downloads do mesmo personagem de 1,9 MB | Endereço repetido: 1. Cada endereço com `_t` novo: mais 1 | Chrome, servidor local com cache de 7 dias, 24/12/2026 |
| Validade do cache dos VALID | De 7 dias para 1 ano | Cabeçalhos do jsDelivr, 24/12/2026 |
| Galeria VALID, 210 personagens | Mediana de 1,87 MB; a maior tem 2,52 MB | Tamanho dos arquivos no GitHub, 24/12/2026 |
| Memória de texturas de um VALID (3 texturas) | De 67 MB para 17 MB, estimados | Cálculo do glTF Transform; a redução para 1024 foi confirmada em celular **emulado**, 24/12/2026 |
| Testes de "Meus personagens", já com os dois personagens | Unitários: 452 no frontend e 432 no backend, todos passando. E2e: 165 passam e 3 falham | As 3 falham igual na `main` em `4adfb07`: `multilingual-story:58` (francês), `story-ending:52` e `story-scene-card:68`; 24/12/2026 |
| Quadros por segundo com um e com dois personagens | 12,3 e 7,8 | Página `/teste/fps`, Chromium sem GPU, 24/12/2026, relatado na entrega do diálogo; não representa um celular |
| Quadros por segundo com um e com dois personagens, em celular real | Um: média 60,6, pior segundo 60, quadro mais longo 19 ms. Dois: 60,6, 60 e 20 ms | iPhone 13 (iOS 27.3.1, Chrome), página `/teste/fps` do site publicado, 25/12/2026, uma medição de 10 s para cada. A tela limita a 60, então o aparelho pode ter folga. A página já esperava os modelos e 3 s antes de contar; a trava no botão veio depois. Não inclui câmera, RA nem voz |
| Quadros por segundo com um avatar | Cerca de 14 | Navegador de teste sem GPU; não representa um celular |
| Testes unitários | 375 no frontend e 398 no backend, todos passando | Histórias interativas, 23/12/2026 |
| Testes e2e | 146 passam e 3 falham | Mesma entrega; falhas relatadas como anteriores a ela |
| Porcentagem do carregamento na AR Rápida | Subiu de 0 a 99 sem recuar, com o avatar padrão (0,66 MB) a 80 KB/s | Chromium em computador, câmera simulada, 24/12/2026 |
| Testes com o carregamento em duas partes | 465 unitários no frontend passam; no e2e, só as 3 falhas antigas | Mesma entrega |
| Tempo de cada fala na tela com o áudio atrasado 1,5 s (gravações de 2 s) | Antes da correção: 0,1 s e 0,6 s. Depois: 5,0 s e 5,4 s, contando a espera pelo áudio | Chromium em computador, rede simulada, 24/12/2026. A duração ainda desconhecida somada à pausa entre falas virava 400 ms; por isso só acontecia na primeira exibição, sem o áudio guardado no navegador |
| Deformação da cabeça ao criar a mandíbula sintética num personagem deslocado e girado | Antes da correção: até 44 cm num esqueleto de teste. Depois: menos de 0,1 mm | Teste unitário, 24/12/2026. Aparecia como uma ponta na cabeça do personagem 2 |
| Ponto da boca no avatar padrão | Antes: atrás da cabeça e cerca de 11 cm acima da boca. Depois: na boca, conferido por imagem | Chromium sem GPU, 24/12/2026, branch `feat/boca-poc` |
| Formas por som em avatares reais | Conferidas em imagem parada: A, P/B/M, O, U e F/V nos dois avatares da demonstração; A, P/B/M e O num avatar VALID | Chrome num computador e Chromium sem GPU, 24/12/2026. Não medido em movimento com a voz real |
| Tamanho do novo avatar padrão | 1,21 MB, contra 1,80 MB na página inicial e 0,66 MB do padrão antigo | Texturas de relevo, brilho e sombra de roupa, cabelo e sapato em 512; rosto em 1024; 24/12/2026 |
| Boca estimada pelo texto contra os sons reais da Azure, nas 4 falas da página inicial (pt, en, es, fr; 9 a 13 s cada) | Tempo com o som certo durante a voz: média de 16% antes e 18% agora. Tempo de boca aberta em pausas: de 73 a 85% antes, e de 1 a 5% agora | Cálculo a cada 10 ms com os áudios publicados, 24/12/2026. A estimativa para de mexer a boca no silêncio, mas quase não acerta o som: ela só dá ritmo. Para a boca certa, a gravação precisa dos tempos da Azure |
| Sons da Azure esticados até o fim do arquivo, como o editor fazia | Só de 16 a 30% do tempo com o som certo, porque a gravação termina em 0,3 a 0,8 s de silêncio; agora não são mais esticados | Mesmo cálculo |
| Testes com a boca nas histórias e o novo avatar padrão | 491 unitários no frontend passam. No e2e, 176 passam e só as 3 falhas antigas restam. No backend, os 433 passam, 4 deles (contagem de visitas) só com o arquivo rodado sozinho: falham quando a máquina está carregada | Branch `feat/boca-nas-historias`, 24/12/2026. O banco de teste caiu no meio da primeira passada do e2e, e a parte interrompida foi repetida |
| Boca com voz real da Azure no site publicado (`fa00787`), com as gravações da página inicial | Som certo em 93 a 100% do tempo de fala, descontado até um quadro de atraso (40 a 80 ms). Com 12 a 14 quadros por segundo, parte dos fechamentos em P, B e M se perdia: 2 de 5 e 5 de 5 em inglês, 4 de 7 em espanhol | Chromium sem GPU, 24/12/2026: navegador em pt, en e es; AR Rápida em pt e en. Em uma medição, com dois testes juntos, o áudio não começou; repetida, funcionou. Falta celular |
| Fechamentos dos lábios em P, B e M que aparecem com poucos quadros por segundo | Antes: 66% a 10 quadros, 75% a 12, 87% a 15 e 95% a 20. Depois, com o fechamento perdido mostrado no quadro seguinte: 100% em todos | Simulação com os 20 fechamentos das 4 gravações da página inicial, branch `fix/labios-poucos-quadros`, 24/12/2026; não medido em celular |
| Animação de parado | De 108 KB para 46 KB | Tamanho do arquivo, 25/12/2026 |
| Formas de boca dos seis personagens prontos | Os cinco da VALID têm todas as formas que o ContAR usa, e o padrão tem os visemas | Leitura dos arquivos e imagem parada de A, P/B/M, O e F/V, 25/12/2026 |
| Boca de cada personagem numa história com duas falas | Cada um fez só os sons da própria fala, na ordem, no navegador e na AR Rápida. A, P/B/M e O conferidos também por imagem | Chromium sem GPU, tempos de som e áudio simulados, 24/12/2026. Não medido com a voz real da Azure nem em celular; a RA de superfície usa o mesmo código e não foi testada |
| Corpo comum dos cinco personagens da VALID usados | Todos os pontos do corpo de cada um (22.102 a 22.181) têm um ponto na mesma posição da textura nos outros quatro, em todos os 20 pares | Leitura dos arquivos, 25/12/2026. Os outros 205 da biblioteca não foram comparados |
| Personagem criado, do arquivo à cena | 1,8 MB depois da compressão (30 MB antes); salvar levou cerca de 12 s. Aparece em "Meus personagens", entra na cena e faz a pose de aceno | Chromium sem GPU, servidor de teste local, branch `feat/criar-avatar`, 25/12/2026. Rosto, pele, cabelo, camisa e abafador mudados |
| Boca e poses de um personagem modificado | A, P/B/M, O e F/V se formam; sete poses conferidas por imagem | Site publicado, com o arquivo trocado só no navegador de teste, 25/12/2026. Primeira versão da mistura; não medido em celular nem com voz real |
| Tamanho dos cabelos feitos por código | De 11 a 28 mil triângulos (tranças nagô 11, crespo curto 18, black power 26, tranças soltas 28), contra 9 a 21 mil dos cabelos da VALID | Contagem no navegador, `ef0ac81`, 25/12/2026. Desempenho em celular não medido |
| Personagens com os cabelos novos, do criador à cena | Black power, óculos e aparelho: 2,3 MB, salvo em cerca de 17 s. Tranças nagô e aparelho: 1,7 MB, cerca de 13 s. A e P/B/M se formam; aceno e apontar conferidos por imagem | Chromium sem GPU, dois testes ao mesmo tempo, servidor local, 25/12/2026 |
| Distância entre trança e cabeça, antes (`ef0ac81`) e depois | Nagô: o ponto mais alto da face de baixo caiu de 2,8 a 3,3 mm acima da pele para 1,2 mm abaixo dela, ou seja, nenhum trecho flutua. Soltas: trechos com mais de 6 mm de vão até o que está embaixo caíram de 29 a 34% para 3 a 9%; com mais de 3 mm, de 45 a 51% para 11 a 22% | Cinco personagens, só a parte acima das orelhas, sem o primeiro anel de cada trança, Chromium, `199bea9`, 25/12/2026. Mede encaixe, não se a trança parece verdadeira para quem usa |
| Tamanho das tranças refeitas | Nagô 14 mil triângulos (eram 11), soltas até 39 mil (eram 28) | Contagem no navegador, `199bea9`, 25/12/2026. Desempenho em celular não medido |
| Altura dos corpos por idade | Criança 1,27 e 1,34 m; adolescente 1,59 e 1,68; adulto 1,72 e 1,81; pessoa idosa 1,68 e 1,77 (bases femininas e masculinas). Mudar o corpo leva de 130 a 240 ms | Chromium sem GPU, `9ffb286`, 25/12/2026 |
| Cotovelo com a bengala de apoio, na pose parado | 20 graus na base feminina e 33 na masculina, que fica um pouco acima da faixa | Duas bases em idade adulta, Chromium, `9ffb286`, 25/12/2026. A faixa clínica é de 15 a 30 graus |
| Personagens novos salvos, comprimidos e abertos de novo | 1,79 a 2,06 MB, com boca e pose certas: cadeira, véu, saia longa, casaco e braço protético; bengala, turbante, jaleco e perna protética; bengala branca, lenço e saia | Três combinações conferidas por imagem, Chromium, mesma branch, 25/12/2026. Não testado: celular real, voz real, RA em aparelho, e as combinações restantes |
| Personagens com rosto separado, estampa e ajustes, salvos, comprimidos e abertos de novo | 1,79, 2,01 e 2,21 MB, com A, P/B/M e E formados e as poses de aceno, apresentação e parado certas | Três combinações conferidas por imagem, Chromium sem GPU, `9539037`, 25/12/2026 |
| Tempo do "Surpreenda-me" | De 4,5 a 5,7 s até o personagem aparecer, com os arquivos já no computador. Cerca de 60% do tempo fica fora do nosso código (leitura de imagens e desenho 3D sem placa de vídeo) | Chromium sem GPU, mesma branch, 25/12/2026. Não medido em celular nem com rede lenta |
| Criador no site publicado | Página pronta em 7,6 s; "Surpreenda-me" em 5,9 s, baixando os arquivos da rede | iPhone 13 emulado no Chromium sem GPU, `9539037`, uma medida só, 25/12/2026. Não é um celular real |
| Peso das 50 miniaturas do criador | 81 KB somadas | Mesma branch, 25/12/2026 |
| Testes do criador | 594 unitários passam; os 4 e2e da página passam, com acessibilidade automática (axe) nas quatro abas, nos temas claro e escuro | Mesma branch, 25/12/2026. Não testado: celular real, voz real, RA em aparelho, leitor de tela, e pessoas usando a página |
| Giro do corpo na pose parado, antes e depois | Cabeça: de 29 graus para o lado para 3. Peito: de 36 para 4. Na VALID, o quadril estava em 0 com o peito em 36, que é a torção vista | Média de 8 s, avatar padrão, padrão antigo e dois da VALID, Chromium, `7bf0e17`, 25/12/2026. Outras dez poses medidas em dois avatares: nenhuma tinha esse giro |
| Personagens com jaleco e bengala, casaco e bengala branca, salvos e abertos de novo | 1,88 e 2,21 MB, com boca e pose certas | Duas combinações conferidas por imagem, Chromium, mesma branch, 25/12/2026. Não testado: celular real, RA em aparelho |

**Limites conhecidos**

- Não há medição registrada em celular real, com um ou com dois avatares. A meta para dois é de pelo menos 30 quadros por segundo.
- Correção de 24/12/2026: este registro dizia que os avatares em uso não têm formas de boca. Vale para o avatar padrão antigo, que usa uma mandíbula sintética. Os dois avatares da história de demonstração têm: um, do Streamoji, com as 52 do ARKit; o outro, do Avaturn, com 72 no rosto, sendo 15 visemas. A compressão no envio as preservou no segundo; o primeiro não foi recomprimido.
- O avatar padrão antigo não tem olhos modelados nem abertura entre os lábios: a mandíbula sintética só estica o queixo.
- A pergunta usa a voz padrão do idioma, e o personagem não move a boca enquanto ela é falada.
- 25/12/2026, criador ampliado, num computador sem GPU com Chromium: 636 testes unitários e 4 de navegador da página passaram. Dois personagens com tudo que é novo somado foram salvos, comprimidos e reabertos com 2,22 e 2,17 MB, iguais ao original à vista. Os 43 desenhos novos de escolha somam 73 KB. O pacote inicial continua em 686 KB.
- O vitiligo saía riscado: cada ponto da borda de um triângulo era pintado duas vezes. Corrigido, com teste.
- Não testado: celular real, RA, leitor de tela, voz real com os rostos novos, e todas as combinações entre cabelos, idades e acessórios.
- 25/12/2026, teste de fontes de personagem, fora do repositório, em computador sem GPU com Chromium. Doze pessoas do MakeHuman, de 6 a 85 anos, montadas por um conversor próprio a partir dos dados CC0, e seis do Rocketbox. Ossos e formas de boca do Rocketbox foram renomeados. Em imagens paradas, as duas abriram a boca nos sons testados (três) e fizeram cinco poses (parado, concordar, triste, andar, dançar). MakeHuman: 36 a 54 mil triângulos, 2,2 a 3,1 MB sem comprimir e 0,68 a 0,79 MB depois da compressão do envio, medida em três. Rocketbox: 6,7 a 12 mil triângulos, 0,76 a 1,74 MB sem a nossa compressão.
- Defeito achado no mesmo teste: personagem cujo arquivo vem com os braços caídos em diagonal, e não abertos na horizontal, fica com os braços para trás do corpo nas nossas animações. Abrir os braços antes de animar resolveu em 12 de 12. Isso pode atingir quem envia avatar próprio.
- 25/12/2026, os 12 do Rocketbox no ContAR, em computador sem GPU com Chromium: arquivos de 0,70 a 1,23 MB, 11 MB no total no servidor; cada história baixa só os que usa. Os sete modelos que já tínhamos à mão (o padrão, o antigo e cinco da VALID) não são alterados pela correção dos braços. Vistos em imagem: seis rostos em cinco sons, os 12 parados, três em nove outras poses e mais três em quatro. No editor, uma pessoa de jaleco e uma criança frente a frente; no celular emulado, a lista e o palco.
- 25/12/2026, primeiro teste do MakeHuman lado a lado com o criador atual, fora do repositório e do site, em computador sem GPU com Chromium: uma adulta e uma criança de 8 anos, com pele refeita, olhos castanhos e os cabelos feitos por código do ContAR (tranças e puffs). Os nossos cabelos funcionaram na cabeça nova depois de definir onde nasce o cabelo e onde ficam as orelhas. Depois da compressão: adulta com 0,96 MB contra 2,02 da atual; criança com 1,03 contra 2,19. Alturas: 1,11 m na criança do MakeHuman, sem cabelo. Vistos em imagem oito formas de boca e as poses parado e andando.
- O que esse teste pediu de ajuste: endireitar as pernas ao carregar, descer a língua e os dentes de baixo com a mandíbula, e apagar da textura da pele o desenho do corpo, deixando só rosto, mãos e pés. Falta: divisões do couro cabeludo, sinais de pele, roupas e recursos de deficiência, que hoje dependem do corpo da VALID.
- 25/12/2026, criador sobre o MakeHuman na página de teste, branch `feat/criador-makehuman`, computador sem GPU com Chromium. As mesmas dez pessoas nos dois corpos, salvas, comprimidas e reabertas: **atual** 1,7 a 2,4 MB, 59 a 100 mil triângulos, 2,8 a 4,7 s para montar e salvar; **novo** 2,7 a 3,2 MB, 35 a 70 mil triângulos, 0,9 a 2,1 s. Uma rodada só, com outra ao mesmo tempo na máquina: os tempos servem para comparar, não como valor absoluto.
- Mesmo teste: todos os dados do corpo novo somam 4,1 MB no servidor, e abrir o primeiro personagem baixou 1,4 MB, num iPhone 13 emulado. A altura das crianças de 5, 8, 11 e 14 anos ficou a menos de 4 cm da mediana usada (teste automático).
- Julgado a olho, por imagem: o corpo novo tem proporções de criança e mais variação de corpo; o atual tem pele, rosto e roupa com mais detalhe, porque vêm de fotografias.
- Defeitos conhecidos do corpo novo: borda do cabelo curto recortada na testa e junto à orelha, listras e bolinhas esticadas no ombro, roupa mais lisa. O vestido do MakeHuman rasgava em corpo largo e foi trocado por camiseta com a saia do ContAR.
- Não testado no corpo novo: celular real, RA, voz real, leitor de tela, e opinião de especialistas ou de pessoas dos grupos representados.
- Limites do teste das duas fontes: semelhança e qualidade foram julgadas a olho, por imagem parada; nada foi visto em celular, em RA ou com voz real, nem por especialistas.
- 25/12/2026, poses e expressões, branch `feat/makehuman-acabamento`, computador sem GPU com Chromium, imagem parada e deslocamento em 4 s. Sete personagens: padrão, um da VALID, os dois corpos do criador (um deles criança) e dois do Rocketbox (um deles criança). **Antes:** as 29 poses eram reconhecíveis em todos e ninguém ficava em T, mas 14 não tinham nenhum deslocamento do corpo. **Depois:** todas as feitas por código se movem, os pés não saem do lugar (menos na reverência, em até 1,5% da altura) e a bengala continua na mão.
- Mesmo teste, fala: os oito sons em cada um dos sete. A boca fecha em P, B e M e abre em A e O em todos; o "U" é pouco arredondado nos do Rocketbox. No corpo novo, som por som, e **não com voz real**.
- Mesmo teste, personagem do corpo novo salvo, comprimido e reaberto com as expressões: 3,25 e 3,30 MB (duas pessoas). A primeira pose levou 10 a 14 ms e cada quadro da animação 0,03 a 0,04 ms, sem contar o desenho.
- Defeito achado no caminho: a respiração guardava a postura da primeira pose, e uma reverência depois de outra pose saía com o peito reto. Corrigido, com teste.
- Estampas do corpo novo medidas ao longo do tecido no ombro e em volta do tronco como ele é: listras e bolinhas deixaram de esticar. Cabelo curto: a nuca ficou reta e sumiram as manchas junto à orelha; **a borda na têmpora ainda sai em degraus**.
- Não testado: as poses e expressões em celular real e em RA, se as pessoas reconhecem cada emoção, e a mão atravessando a saia longa ao andar e dançar, que continua. O avatar antigo (`default_model.glb`) não tem formas de rosto: nele só o corpo mostra a emoção.
- 25/12/2026, acabamento do corpo novo, branch `feat/criador-um-corpo`, computador sem GPU com Chromium. As mesmas dez pessoas salvas, comprimidas e reabertas: **0,69 a 1,17 MB, 35 a 73 mil triângulos, 0,7 a 1,3 s para montar e salvar**, contra 2,7 a 3,3 MB antes e 1,7 a 2,4 MB no corpo da VALID. Dois terços do arquivo eram listas de trabalho da montagem, escritas nele por engano.
- Mesmo teste, mão dentro da saia: parte dos pontos da mão que passa do contorno do pano, no pior de dez quadros, cinco corpos. Andando, caiu de até 46% para até 1%; nas poses paradas, de até 55% para até 24%. Na de respiração, a medida ainda acusa a mão encostada no pano, mas na imagem ela fica à vista. Correndo, até 40%, e dançando, até 28%.
- Cabelo curto: os degraus na têmpora vinham da malha de origem, que ali tem triângulos grandes. A linha do cabelo passou a ser medida ao redor da cabeça, suavizada e cortada no espaço, com a raiz pintada na pele. Visto em sete cortes, de frente e de lado.
- Defeito achado no caminho: com a boca aberta, um dente de trás aparecia sozinho no canto dos lábios. Os do fundo agora escurecem, e a arcada só recua com a boca fechada.
- Não testado neste acabamento: celular real, RA, voz real, leitor de tela, e a opinião de especialistas ou de pessoas dos grupos representados.
- 26/12/2026, cabelos, acessórios e corpo, branch `feat/cabelos-acessorios-inclusao`, computador sem GPU com Chromium, julgado em imagem parada. **Defeitos que estavam no ar:** o fone ficava atrás da orelha e afastado da cabeça; óculos, aparelho auditivo e implante ficavam soltos, mais em criança, porque a caixa da orelha incluía parte da bochecha; crespo curto, black power e coques tinham um buraco atrás da cabeça, porque a máscara dos olhos atravessava o crânio. Corrigidos, em adulto e criança.
- Mesmo teste: as doze pessoas salvas, comprimidas e reabertas ficaram entre 0,68 e 1,23 MB, com 39 a 84 mil triângulos, e levaram 0,7 a 2,0 s. Os 28 cabelos foram vistos de frente e de trás, em doze rostos.
- Mesmo teste: muletas, andador e bengala vistos parado e em cinco poses. Muletas e andador são soltos quando a pose levanta a mão, e a muleta solta fica pendurada pelo apoio do antebraço.
- Falta neste corpo: os dentes de cima quase não aparecem quando ele fala; o jaleco e o casaco não são oferecidos com a túnica, que os atravessava.
- Não testado: celular real, RA, voz real, leitor de tela, e a opinião de quem usa muleta, andador, prótese ou aparelho, ou vive com amputação.
- 26/12/2026, variedade dos cabelos, branch `feat/cabelos-variedade`, computador sem GPU com Chromium, julgado em imagem parada: os cabelos soltos vistos em quatro poses, em adulto e criança, com jaleco, cadeira de rodas, óculos, fone e aparelho auditivo. Salvos, seis personagens com eles ficaram entre 0,81 e 1,34 MB e 44 a 86 mil triângulos; na primeira versão chegavam a 1,59 MB e 105 mil, e as mechas foram reduzidas.
- Limites destes cabelos: são presos à cabeça e não balançam, então ao baixar muito a cabeça a parte que estava nas costas se afasta delas; em criança, a mecha da frente ainda some um pouco na camiseta sobre o ombro.
- Não testado: celular real, RA e o desempenho de dois personagens de cabelo longo juntos.
- 26/12/2026, cabelos refeitos, branch `feat/cabelos-refeitos`, computador sem GPU com Chromium, julgado em imagem parada e lado a lado com os de `ae99d41`: os dezenove cortes novos ou refeitos vistos de frente, de lado e de trás, em adulto e criança, em três poses, com casaco, óculos e fone, e com os controles nos extremos. Salvos, nove personagens ficaram entre 0,75 e 1,30 MB e 37 a 67 mil triângulos (o crespo solto, de 93 mil para 51 mil ao não subdividir a malha).
- Limites: o cabelo longo segue as costas, mas não balança; no comprimento mínimo, o longo liso fica com a ponta irregular; na trança única loira aparecem manchas do desenho de origem.
- Não testado: celular real, RA, e a opinião de quem tem cabelo cacheado ou crespo sobre como ficaram.

## Em aberto

- [ ] Submissão ao CEP e definição do controlador dos dados
- [ ] Teste em celular real das histórias interativas e da sessão mediada
- [ ] Medir em celular real a memória e os quadros por segundo com as texturas reduzidas, e a qualidade no rosto de perto
- [ ] Carregamento da AR Rápida em celular real, com 4G. Falta também conferir se o Cloudinary informa o tamanho dos arquivos; sem ele o aviso aparece sem porcentagem
- [ ] Gerar de novo o áudio das histórias já publicadas, para a boca seguir os sons reais; separar o texto por frases melhoraria a estimativa para cerca de 24%, e não foi feito
- [ ] Conferir a sincronia da boca com a voz real em celular, e se um áudio gerado no editor guarda os tempos dos sons
- [ ] Termos do Avaturn para usar um avatar como personagem padrão de outras pessoas
- [ ] Num avatar do Avaturn, os dentes aparecem com a borda irregular quando a boca abre
- [ ] Editor em celular real: painel, teclado e toque só foram vistos em celular emulado
- [ ] Validar com especialistas os seis personagens prontos
- [ ] Medir dois personagens num Android intermediário real com `/teste/fps`; meta de 30 quadros por segundo (o iPhone 13 já alcança, 25/12/2026). Se não alcançar, `DIALOGUE_ENABLED=false` desliga o segundo
- [ ] Criador de personagem (`/teste/avatar`): validar as opções e os nomes com especialistas e com pessoas dos grupos representados, que ainda não viram nada; testar em celular real, em RA e com voz real
- [ ] Desenhos dos sinais de pele, dos cabelos crespos, dos aparelhos e dos símbolos: conferir com quem tem ou usa. O desenho comercial do cordão de girassóis pode ter marca registrada fora do Brasil; o do ContAR é próprio, e isso não foi verificado
- [ ] Cadeira de rodas: rodas que giram e braços que a empurram
- [ ] Observar terapeutas e professores usando o criador: se entendem as abas, os controles e os nomes das silhuetas
- [ ] Levar o criador para dentro do editor e permitir reabrir um personagem salvo para mudar
- [ ] Detalhes de caimento a melhorar: pontas do véu levantam nos ombros, a barriga passa um pouco da cintura da saia no corpo maior, e um resto de sombra aparece no tornozelo sob a saia
- [ ] Em RA, um personagem criança sozinho aparece do mesmo tamanho que um adulto; com dois, a diferença se mantém
- [ ] Personagens do Rocketbox: ver em celular real, em RA e com voz real; validar com especialistas quais profissões faltam. O capacete de bombeiro e alguns uniformes são de fora do Brasil
- [x] Decidir qual corpo fica no criador: o do MakeHuman (25/12/2026)
- [ ] Ver o corpo novo em celular real, em RA e com voz real, agora que é o único do criador
- [ ] Validar com especialistas quais emoções oferecer e se as expressões e os gestos são reconhecidos, inclusive por pessoas autistas
- [ ] Escolher a expressão do rosto separada da pose
- [ ] Mão que ainda entra na saia ao correr e dançar

## Histórico de entregas

| Data | Entrega | Commits |
|---|---|---|
| 21/12/2026 | Player acessível e preferências de quem assiste | `de23c3a` a `c7d45fc` |
| 21/12/2026 | Sessões com consentimento | `7badc3f`, `8cc715e` |
| 21/12/2026 | Papéis, grupos e convites | `818ad67`, `3cb274c` |
| 23/12/2026 | Sessão mediada por QR code | `d5a60c3` a `e09c1da` |
| 23/12/2026 | Histórias interativas, parte 1 | `b6e46b9` a `19fa076` |
| 24/12/2026 | Diálogo da pergunta para toque e celular deitado | `052f9a4` |
| 24/12/2026 | Dois personagens em turnos | `cec9526` a `fe13a5b` |
| 24/12/2026 | Meus personagens, endereço único e compressão no envio | `719bce3` a `7a988ee` |
| 24/12/2026 | Enquadramento durante perguntas e troca de cena em diálogos | `2a96b2d`, `3f4f5bf` |
| 24/12/2026 | Carregamento da AR Rápida em duas partes | `c67dd9a`, `1212a19` |
| 24/12/2026 | Falas de um diálogo não passam mais antes de o áudio chegar | `16d6507`, `ce7f4a2` |
| 24/12/2026 | Submenu do personagem 2 no editor | branch `feat/submenu-personagem-2` |
| 24/12/2026 | Prova de conceito da boca som por som, e mandíbula sintética no lugar certo | branch `feat/boca-poc` |
| 24/12/2026 | Boca som por som nas histórias e nas RAs, e novo avatar padrão | `fa00787` |
| 25/12/2026 | Lábios fecham em P, B e M com poucos quadros por segundo | `bc5ecc1` |
| 25/12/2026 | Personagens prontos, editor no celular e animação de parado mais calma | `2a49be1` |
| 25/12/2026 | Personagens numa aba só, e boca mais suave nos da VALID | `3c1f281` |
| 25/12/2026 | Prova de conceito do criador de personagem | `146680e` |
| 25/12/2026 | Cabelos crespos e trançados, careca e aparelho auditivo no criador | `ef0ac81` |
| 25/12/2026 | Tranças que seguem o formato da cabeça, com divisões no couro cabeludo | `199bea9` |
| 25/12/2026 | Idades, tipos de corpo, roupas, véu, turbante, cadeira de rodas, bengalas e próteses no criador | `9ffb286` |
| 25/12/2026 | Dez pessoas prontas, rosto e silhueta separados, controles contínuos, estampas, miniaturas, desfazer e rascunho no criador | `9539037` |
| 25/12/2026 | Personagem parado de frente, mãos nas bengalas, jaleco e casaco refeitos, girar e aproximar no criador | `7bf0e17` |
| 25/12/2026 | Mais rostos, cabelos, sinais de pele, barbas, recursos de deficiência e símbolos no criador; conferência com as 17 diretrizes | `bf37618` |
| 25/12/2026 | Pesquisa de fontes de personagem e texto das licenças no site | `29cd29c` |
| 25/12/2026 | Doze personagens do Rocketbox e braços de avatares em diagonal | `29cd29c` |
| 25/12/2026 | Palco inteiro à vista ao escolher personagem no celular | `c11a6ba` |
| 25/12/2026 | Primeiro teste do MakeHuman ao lado do criador atual, só registro | `eb2c208`, na branch |
| 25/12/2026 | Criador sobre o MakeHuman, ao lado do atual, na página de teste | `9444053` |
| 25/12/2026 | Poses refeitas, com movimento e expressão no rosto; estampas e cabelo curto do corpo novo | `3bb5167` |
| 25/12/2026 | Corpo do MakeHuman acabado (cabelo, pele, roupa, arquivo menor) e único no criador | `90f7bae` |
| 26/12/2026 | Cabelos em mechas e nove novos, acessórios medidos na orelha, lado da prótese, amputação, gravidez, muletas, andador e lista do que se usa | `f57d9e3` |
| 26/12/2026 | Cabelos longos e médios, calvície parcial, presos, controle de comprimento e volume, lista por tipo | `ae99d41` |
| 26/12/2026 | Onze cabelos refeitos a partir de modelos de artistas, e sete novos | branch `feat/cabelos-refeitos` |

## Como manter

Ao terminar uma entrega, no mesmo PR:

1. **Decisão nova:** uma linha com data, motivo e base. Diga se a base é fonte lida ou decisão de projeto. Se uma decisão mudar, acrescente outra linha; não apague a antiga.
2. **Referência nova:** o que sustenta, o que não sustenta e quanto foi lido (inteira, parte ou resumo).
3. **Medição nova:** aparelho, commit e data. Diga também o que não foi testado.
4. **Histórico:** uma linha com data, entrega e commits.
