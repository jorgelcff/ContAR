# Mediação: papéis, grupos e acompanhamento

**Situação:** desenho aprovado em 21/12/2026, com todas as recomendações da [seção 10](#10-decisões). O código vem em três partes ([seção 11](#11-entrega-sugerida-da-etapa-b)). **A coleta ainda não está liberada:** falta definir quem é o controlador dos dados e se é pesquisa.

Este documento continua [sessoes-lgpd.md](sessoes-lgpd.md). Tudo o que está lá segue valendo: criança só como código sorteado, nada gravado sem autorização, hora arredondada, guarda de 6 meses, nenhum texto livre nas sessões. Também não substitui a revisão do CEP nem do encarregado de dados da UFPE.

## 1. Em resumo

- Um **mediador** (terapeuta ou professor) cria um grupo e acrescenta crianças, cada uma como um código sorteado.
- O **responsável** recebe um convite, lê o termo e autoriza. Antes disso, o grupo tem só um código vazio: sem ajustes, sem sessões.
- Com a autorização, o mediador guarda os ajustes da criança, atribui histórias, conduz sessões e vê a linha do tempo.
- O responsável acompanha o progresso e pode retirar a autorização quando quiser, sem criar conta.
- **Quem escreveu a história não vê nada sobre as crianças.** Quem administra o ContAR também não.
- **Quem abre uma história pelo link continua anônimo**, como hoje.

### O que muda em relação às sessões da etapa anterior

| Hoje | Com a mediação |
|---|---|
| Sessões e autorizações pertencem ao dono da história | Pertencem ao **grupo** |
| Só o dono da história conduz | Qualquer mediador do grupo conduz |
| Contas liberadas em `SESSION_RECORDING_EMAILS` | Papel "mediador", dado por um admin |
| Apagar a história apaga as sessões | As sessões ficam, como "História removida": apagar é decisão do grupo e do responsável, não do autor |
| Termo 1.0: "quem conduz a atividade" vê | Termo 2.0: "os mediadores do grupo" veem, e os ajustes ficam guardados |

O caminho antigo (participantes dentro de uma história) deixa de existir, para não haver dois lugares com regras diferentes. Como a coleta ainda não foi liberada, não deve haver dados reais para migrar; confiro isso antes de remover.

## 2. Papéis

| Papel | Quem é | Como se obtém |
|---|---|---|
| **Autor** | Quem cria histórias | Toda conta nova |
| **Mediador** | Terapeuta ou professor que acompanha crianças. Também é autor | Um admin libera, depois de conferir quem é |
| **Responsável** | Mãe, pai ou responsável legal | Não é papel de conta: é quem tem o código recebido ao autorizar |
| **Admin** | Equipe do ContAR | Lista `ADMIN_EMAILS` do servidor, que já existe |

- **O responsável não precisa de conta.** Exigir email e senha para retirar uma autorização dificultaria um direito e nos faria guardar mais um dado.
- **Um responsável que queira conduzir em casa** pode pedir para ser mediador e criar um grupo com a própria criança.
- **O admin fica no servidor, não num campo editável.** Assim, uma falha na tela nunca transforma alguém em admin.
- **O papel é conferido no banco a cada pedido**, e não no login, que vale por uma semana. Tirar o papel tem efeito imediato.

### O que cada um pode ver e fazer

| | Autor | Mediador do grupo | Dono do grupo | Responsável | Admin |
|---|---|---|---|---|---|
| Criar e publicar histórias | Sim | Sim | Sim | Não | Como autor |
| Contadores da própria história | Sim | Sim | Sim | Não | Como autor |
| Criar grupo | Não | Sim | Sim | Não | Não |
| Ver os códigos e os ajustes | Não | Sim | Sim | Só da sua criança | Não |
| Mudar ajustes e atribuir histórias | Não | Sim | Sim | Não | Não |
| Conduzir sessão | Não | Sim | Sim | Não | Não |
| Ver sessões e progresso | Não | Sim | Sim | Só da sua criança | Não |
| Convidar responsável | Não | Sim | Sim | Não | Não |
| Ver o nome do responsável | Não | Só de quem convidou | Sim | O próprio | Não |
| Exportar dados | Não | Não | Sim | Só da sua criança | Não |
| Apagar sessão ou criança | Não | Não | Sim | Só da sua criança | Não |
| Convidar ou remover mediador | Não | Não | Sim | Não | Não |
| Dar ou retirar o papel de mediador | Não | Não | Não | Não | Sim |

**O admin vê** a lista de mediadores, quantos grupos cada um tem e a situação deles. **Não vê** nome de grupo, código, sessão nem responsável. Quem tem acesso direto ao banco continua podendo ver os códigos; o termo já avisa isso.

**O autor não fica sabendo** que sua história foi atribuída, e as sessões mediadas não entram nos contadores dela. Um contador que sobe de 0 para 1 já diria algo.

## 3. Grupos

Um grupo é uma turma ou um atendimento. Ele tem um dono, outros mediadores se houver, e as crianças.

- **Nome do grupo:** é o único texto livre deste desenho, porque sem ele o mediador não distingue os grupos. A tela pede um nome neutro ("Terça, tarde") e avisa para não escrever nome de criança nem diagnóstico. Só os mediadores do grupo o veem, e ele não sai em exportação.
- **Outro mediador** entra por convite do dono. Precisa já ter o papel de mediador e aceitar.
- **Acrescentar uma criança** é apertar um botão: o sistema sorteia o código. Não há campo para nome, idade ou observação. A lista "código ↔ criança" continua fora do ContAR.
- **Cada criança pertence a um só grupo.** Se ela frequenta a escola e a clínica, são dois códigos e duas autorizações. A escola não descobre que existe a clínica, e o responsável pode encerrar uma sem mexer na outra.

### Situações de uma criança no grupo

| Situação | O que existe no banco | O que o mediador pode fazer |
|---|---|---|
| Aguardando autorização | Código e convite | Reenviar ou cancelar o convite |
| A confirmar | O mesmo, mais a autorização recebida | Confirmar que foi mesmo o responsável |
| Ativa | Ajustes, histórias atribuídas e sessões | Tudo |
| Pausada: o termo mudou | O que já havia | Ver e pedir novo aceite; nada novo é gravado |
| Retirada, com registros mantidos | Só as sessões, até vencerem | Ver |
| Retirada e apagada | Nada | Nada: ela some da lista |

Uma criança sem autorização pode ver qualquer história do mesmo jeito, no modo anônimo. Só não terá ajustes guardados nem registros.

## 4. Convite e autorização

### Passo a passo

1. O mediador aperta "Convidar responsável". O sistema gera um **link** e um **código curto**, com as mesmas letras, que valem uma vez e por 7 dias.
2. O mediador entrega do jeito que preferir: QR code na tela, papel ou mensagem. O ContAR não envia nada, para não precisar guardar telefone nem email.
3. O responsável abre, escolhe o idioma, lê o termo, marca as duas caixas e escreve nome e parentesco. Também pode recusar.
4. A tela mostra **uma única vez** o código do responsável, para guardar. Diferente de hoje, o mediador não o vê quando o responsável usa o próprio celular.
5. O mediador **confirma** que falou com essa pessoa e que ela é a responsável. Só então a criança fica ativa.

**Por que o passo 5:** até agora a autorização era presencial. Um link pode ser encaminhado, e a lei pede esforço razoável para verificar quem autorizou (LGPD, art. 14, § 5º). O mediador confere pelo nome informado, sem pedir documento nem CPF.

**O papel continua possível:** o mediador imprime o termo, guarda o original assinado e registra "assinado em papel".

### Detalhes do link
- O código do convite vai depois do `#` do endereço, parte que o navegador não envia ao servidor. Assim, ele não aparece em logs. A página o retira do endereço ao abrir.
- O banco guarda só o hash do convite. Aberto, usado, vencido ou cancelado, a resposta para quem tenta adivinhar é a mesma.
- A mensagem pronta para copiar não cita criança, diagnóstico nem nome do grupo.

### O que a autorização cobre
A autorização vale para **aquela criança naquele grupo**, e não para uma conta ou uma história. O termo passa para a versão 2.0, com estas mudanças:

> **Quem pede:** [nome e instituição de quem convida], com a plataforma ContAR (CIn/UFPE).
>
> **O que será guardado:** os ajustes que ajudam a criança (ritmo, legenda, volume, modo calmo e avanço manual), as histórias indicadas para ela e, em cada sessão, a história usada, o dia e a hora aproximada, a duração, as cenas vistas, as pausas, as repetições e os ajustes.
>
> **Para quê:** abrir as histórias já do jeito que a criança prefere e acompanhar como ela as usa.
>
> **Quem pode ver:** os mediadores do grupo. Na sua página você vê sempre quem são. Se alguém entrar, a página avisa em destaque, e você pode retirar a autorização.
>
> **O que isto não é:** uma avaliação ou um diagnóstico da criança.

O restante segue o termo 1.0. Quem aceitou o 1.0 precisa aceitar o 2.0, porque mudam a finalidade e quem recebe os dados.

**Entrada de um novo mediador:** a lei exige informar com destaque mudanças no uso compartilhado, e o responsável pode então retirar a autorização (LGPD, art. 8º, § 6º, com art. 9º, V). Como não guardamos contato dele, o aviso fica na página, e a tela lembra o dono de avisar pessoalmente.

### A vontade da criança
Com o convite a distância, ninguém pergunta à criança na hora do aceite. A pergunta passa para o **início da primeira sessão**, com o mesmo texto de hoje, e quem conduz marca a resposta. Se for não, a história abre sem registro. Nas sessões seguintes, a tela só lembra de respeitar um "não".

## 5. Quando alguém sai ou a autorização acaba

### Um mediador sai ou é removido
- Perde o acesso no pedido seguinte ao servidor. Uma sessão que ele esteja conduzindo para de ser gravada, e a história continua.
- As sessões, os ajustes e as crianças ficam no grupo.
- As histórias dele que não são públicas deixam de abrir para o grupo e aparecem na lista como "História indisponível".
- O nome dele sai da página do responsável.
- **Limite:** arquivos já baixados ficam com quem baixou. Por isso só o dono exporta, e o sistema anota a exportação.

### O dono sai
Um grupo não fica sem dono. Ele escolhe:
- **passar o grupo** a outro mediador que aceite; ou
- **encerrar o grupo**, o que apaga crianças, ajustes e sessões, depois de um aviso com as quantidades.

O mesmo vale para apagar a conta: quem é dono de um grupo com outros mediadores vê antes a opção de passá-lo.

### Um admin retira o papel do dono
O acesso para na hora e o grupo fica congelado: nada novo é gravado. Os responsáveis continuam entrando. O admin pode passar o grupo a outro mediador dele, sem ver o conteúdo. Se ninguém assumir em 30 dias, tudo é apagado.

### O responsável retira a autorização
As duas opções de hoje continuam:

| | Parar e apagar tudo (já marcada) | Só parar |
|---|---|---|
| Sessões | Apagadas na hora | Ficam até completar 6 meses |
| Ajustes e histórias atribuídas | Apagados | Apagados: não há mais para que usá-los |
| Sessão em andamento | Para de gravar em até 10 segundos | O mesmo |
| Lista do grupo | A criança some | Aparece como "Autorização retirada" |
| Prova do aceite | 5 anos, sem nome nem código | O mesmo, depois que as sessões vencem |

A história aberta **mantém os ajustes até o fim**. Trocar ritmo e som no meio da cena puniria a criança pela decisão do adulto. O mediador não recebe motivo nem campo para perguntar.

### Outros casos

| Caso | O que acontece |
|---|---|
| Convite vence ou é recusado | Nada foi gravado. O código vazio sai em 7 dias |
| Ninguém confirma o aceite | Enquanto isso, o código recebido não abre nenhum registro. O aceite é apagado em 30 dias |
| Responsável perde o código | O mediador faz um novo convite. O código antigo deixa de valer quando o novo aceite é confirmado |
| 6 meses sem sessões | Criança, ajustes e autorização são apagados, como hoje |
| Autor apaga a história | A atribuição some; as sessões ficam como "História indisponível" |
| Autor tira a história do ar | Quem não é o autor deixa de poder abri-la; o painel mostra "Indisponível" |

## 6. O que o mediador faz

### Ajustes da criança
Os mesmos do player: ritmo da fala e dos movimentos, legenda, volume, modo calmo e avanço manual. São aplicados ao abrir a história e **não alteram os ajustes do aparelho**. Se algo mudar durante a sessão, o painel pergunta depois ao mediador se quer guardar no perfil; a criança não vê a pergunta.

Para os visitantes anônimos, os ajustes continuam só no aparelho.

### Histórias atribuídas
O mediador atribui a uma criança ou ao grupo inteiro. Só valem:
- **histórias públicas**, dele ou de outra pessoa, coladas pelo link; e
- **histórias próprias não publicadas**. Todos os mediadores do grupo podem abri-las, mas não editar.

A segunda opção é importante: uma história feita para uma criança pode conter o nome ou a foto dela, e obrigar a publicar exporia isso a qualquer pessoa com o link.

Se o autor sai do grupo, ou alguém de fora despublica a história dele, ela deixa de abrir ali e aparece como "História indisponível", sem o título. Continua na lista para alguém perceber e trocar.

### Progresso
- Por criança: sessões, histórias concluídas, a cena em que mais pausou, onde parou, e a linha do tempo atual.
- **Sem nota, meta, ranking ou comparação entre crianças.** Uma pausa pode ser dificuldade, interesse ou a campainha tocando. A tela descreve o que aconteceu e não interpreta.
- Resumo do grupo inteiro só com 5 crianças ou mais, para um número não apontar para uma delas.

### Sessão mediada
**No aparelho do mediador:** ele escolhe a criança e a história, e aperta "Iniciar" (navegador ou RA).

**Em outro celular ou tablet:** o painel mostra um QR code que vale 10 minutos e uma vez.
- O aparelho abre a história com os ajustes da criança, **sem a conta do mediador**.
- Ele só consegue ler aquela história e enviar os eventos daquela sessão. Não vê outras crianças nem sessões anteriores.
- O acesso acaba com a história, após 4 horas ou se a página for recarregada. Nada fica guardado no aparelho.
- O mediador pode encerrar a sessão pelo painel.

Isso também resolve um risco que hoje só é atenuado: a criança segurar um aparelho com a conta do adulto aberta.

O aviso "Registrando" e o botão de parar continuam em todos os casos.

**Como ficou (branch `feat/sessao-mediada`):**
- O código do QR code são 256 bits aleatórios, guardados só como hash. Vai depois do `#` (`/m#código`), então o navegador não o manda ao servidor nem para os logs, e a página o tira do endereço antes de usar. O aparelho recebe a história, o modo, o fim e os ajustes da criança: nenhum nome, código da criança ou id de grupo.
- "Abrir neste aparelho" usa o mesmo código. Não existe mais sessão com a conta do mediador.
- A sessão também acaba se a história for tirada da criança, se o grupo for suspenso ou se o mediador que criou o código sair do grupo. Um código novo para a mesma criança substitui o anterior.
- Ao recarregar, o servidor fecha a sessão como "abandonada" mesmo que o último evento do aparelho se perca. Quando o mediador encerra, o aparelho só descobre no próximo envio (até uns 10 s depois do próximo evento); o servidor já recusa tudo desde o encerramento.
- Os ajustes da criança ficam por cima dos padrões do player, não dos do aparelho, e o que mudar na sessão não é gravado no aparelho. No fim, o painel compara o último evento de ajustes da sessão com o perfil e pergunta se quer guardar a diferença. O volume não é registrado na sessão, então mudança de volume não aparece nessa pergunta.
- Antes de remover o caminho antigo, conferi produção só com leitura: 0 sessões e 0 autorizações, de qualquer tipo.

## 7. O que o responsável vê

A página "Minha autorização" cresce, com o mesmo código:
- o progresso da criança e a linha do tempo;
- os ajustes guardados e as histórias atribuídas;
- **quem são os mediadores hoje**, com destaque para quem entrou depois da autorização;
- o termo aceito.

Progresso e ajustes são **só leitura**. Continuam os botões para baixar, apagar e retirar a autorização: são direitos previstos em lei (LGPD, arts. 8º, § 5º, e 18).

Ele não vê o nome do grupo, quantas crianças há nem os outros códigos. O título de uma história aparece como o autor a escreveu.

## 8. Dados e permissões

### Modelos

| Modelo | Campos | Observação |
|---|---|---|
| `User` | + `role`: `author` ou `mediator`; quem mudou e quando | `admin` vem de `ADMIN_EMAILS` |
| `Group` | nome, dono, mediadores (conta e data de entrada), situação | |
| `Participant` | código, grupo, situação, ajustes, histórias atribuídas | Código único dentro do grupo |
| `Invite` | hash, tipo (responsável ou mediador), participante ou grupo, quem convidou, validade | Apagado pelo banco ao vencer |
| `Consent` | + `groupId`, `participantId`, confirmação do mediador | A resposta da criança passa a vir na primeira sessão |
| `Session` | + `groupId`, `participantId` | Não guarda qual mediador conduziu: ninguém pediu, e isso vigiaria o trabalho dele |
| `DataAccess` | + entradas e saídas do grupo, mudança de papel, abertura do nome do responsável | LGPD, art. 37 |

Atribuições ao grupo inteiro ficam no `Group`, então valem também para quem entrar depois.

### Regra de acesso
Um único middleware resolve a permissão, sempre no banco e nesta ordem:
1. a conta tem o papel?
2. pertence a este grupo?
3. este participante, sessão ou convite é **deste** grupo?
4. a ação exige ser dono?

**Quem não pode ver recebe "não existe" (404)**, igual a um endereço errado. "Proibido" confirmaria que a criança está ali. O erro 403 fica para quem já pertence ao grupo e tenta algo reservado ao dono.

### Testes de permissão
Cada rota será testada com estas contas: sem login, autor, mediador de outro grupo, mediador removido, mediador do grupo, dono, admin, responsável daquela criança e de outra. Um teste percorre a lista de rotas registradas e **falha se alguma não estiver na tabela**, para uma rota nova não escapar.

Também com teste:
- participante de um grupo pedido pelo endereço de outro;
- convite usado duas vezes, vencido, ou de tipo trocado;
- acesso do celular da criança tentando ler qualquer outra coisa;
- autorização retirada e mediador removido no meio da sessão.

## 9. Riscos

| Risco | Proteção |
|---|---|
| Mediador ver crianças de outro grupo | Regra única de acesso e testes por rota |
| Link do convite cair em outra mão | Uso único, 7 dias, confirmação do mediador antes de ativar |
| Alguém se passar por terapeuta | Papel dado por um admin, depois de conferir |
| Nome de criança no nome do grupo | Aviso na tela; o nome não sai em exportação. **Não há como impedir de fato** |
| Progresso virar avaliação | Sem nota nem comparação; o termo e a tela dizem o que isso não é |
| Mediador sair levando dados | Só o dono exporta, e fica anotado. Print de tela não tem como impedir |
| Celular da criança com a conta aberta | QR code com acesso só àquela sessão |
| Grupo abandonado | 6 meses sem uso apaga; sem dono, 30 dias |

**O ContAR não é prontuário.** Terapeutas podem ter regras do próprio conselho sobre registro e guarda. Não pesquisei essas normas; cada profissional deve segui-las fora do ContAR, e a tela do mediador dirá isso.

## 10. Decisões

Aprovadas em 21/12/2026, todas como recomendado.

| # | Decisão | Recomendação |
|---|---|---|
| 1 | Quem libera mediadores? | Você, como admin, depois de conferir quem é. Cadastro aberto deixaria qualquer pessoa reunir dados de crianças |
| 2 | O responsável precisa de conta? | Não, só do código |
| 3 | Aceite a distância exige confirmação do mediador? | Sim |
| 4 | Novo mediador exige novo aceite? | Não: aviso em destaque na página, com opção de retirar. Mais protetor: exigir de novo quando for de outra instituição |
| 5 | Criança em dois lugares: um código ou dois? | Dois, sem ligação entre eles |
| 6 | Histórias não publicadas podem ser atribuídas? | Sim, abertas só para os mediadores do grupo |
| 7 | Sessão em outro aparelho sem login, por QR code? | Sim. É um acréscimo ao seu pedido, para a conta não ficar na mão da criança |
| 8 | Remover o caminho antigo, por história? | Sim |
| 9 | Quem exporta e apaga? | Só o dono e o responsável |

### Ainda impedem a coleta
**Pendentes em 21/12/2026.** Vêm da etapa anterior e agora pesam mais:
- **É pesquisa?** Então o CEP aprova antes, e o termo 2.0 é só ponto de partida.
- **Quem é o controlador?** Com escolas e clínicas, cada uma pode ser a controladora das suas crianças, e o ContAR, o operador que segue as instruções dela (LGPD, art. 39). Isso pede um acordo escrito com cada instituição. É a pergunta mais importante para levar ao encarregado de dados da UFPE.

## 11. Entrega sugerida da etapa B

Em três PRs, para você conseguir revisar cada um. O caminho antigo, por história, sai no terceiro, junto com a sessão mediada que o substitui:
1. **Papéis, grupos, convites e permissões**, com os testes. Sem painel ainda.
2. **Painel do mediador e página do responsável**, com ajustes, histórias e progresso.
3. **Sessão mediada**, no navegador, na RA e por QR code.

Textos nos 4 idiomas em cada um. A coleta continua desligada até as pendências da seção 10.

Fora do escopo: mensagens entre mediador e responsável, notificações, agenda, relatórios clínicos e administração por instituição.

## 12. Fontes

- [LGPD, Lei 13.709/2018, texto atualizado](https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html): arts. 8º, 9º, 14, 18, 37, 39 e 42
- As demais estão em [sessoes-lgpd.md](sessoes-lgpd.md#11-fontes)
