# Sessões de uso com consentimento: desenho de privacidade

**Situação:** desenho aprovado em 21/12/2026, com as recomendações da [seção 9](#9-decisões), e implementado na branch `feat/sessoes-lgpd`. **A coleta ainda não está liberada:** faltam as decisões 2 e 3.

Este documento foi feito a partir do texto das leis, mas não substitui a revisão do Comitê de Ética em Pesquisa (CEP) nem do encarregado de dados da UFPE.

## 1. O que muda e o que não muda

- **Quem abre uma história pelo link continua anônimo.** Nada é gravado sobre essa pessoa. Seguem existindo só os contadores de hoje: aberturas, conclusões e origem do link.
- **Uma sessão só é gravada quando** o dono da história, com login, escolhe uma participante com consentimento ativo e aperta "Iniciar sessão registrada".
- **Durante a sessão** aparece o aviso "Registrando", com um botão para parar de registrar. A história continua depois disso.

### Antes de usar com crianças
Se os dados forem usados em pesquisa (TCC, artigo, SVR), a lei exige aprovação prévia do CEP (Lei 14.874/2024, art. 6º). Nesse caso, o termo da seção 4 é só ponto de partida: vale o texto que o CEP aprovar. **O código pode ficar pronto antes; a coleta, não.**

## 2. Quais dados, e por quê

### Sessão

| Dado | Para quê |
|---|---|
| `storyId` | Saber qual história foi usada |
| `participantCode` | Comparar sessões da mesma criança sem saber quem ela é |
| `consentId` | Provar que havia autorização e apagar tudo se ela for retirada |
| `startedAt`, só com data e hora cheia (ex.: 14h) | Ordenar as sessões; o minuto exato ajudaria a identificar a criança pela agenda |
| `endedAt`, calculado pela duração | Saber quanto durou |
| `mode`: navegador ou RA | O ritmo é diferente em cada um |
| `appVersion` | Não comparar versões que se comportam de outro jeito |
| `events` | Ver abaixo |

### Eventos
Cada evento tem o tipo, o número da cena e o tempo em segundos desde o início.

| Evento | Pergunta que responde |
|---|---|
| Cena iniciada, cena concluída | Até onde a criança foi? |
| Pausa, retomada | Onde precisou de tempo? |
| Voltar, ouvir de novo | O que quis repetir? |
| Pular cena | O que não interessou? |
| Preferências no início e cada mudança | Quais ajustes ajudaram? |
| História concluída, abandono, registro interrompido | Como terminou? |

As preferências gravadas são: modo calmo, avanço manual, velocidade da fala e dos movimentos, tipo de texto e som ligado ou desligado. O nível do volume fica de fora, porque não responde a nenhuma pergunta.

"Abandono" significa que a história parou antes do fim. Não indica o motivo, e a tela dirá isso, para ninguém ler como desinteresse.

### Consentimento

| Dado | Para quê |
|---|---|
| `consentId`, `ownerId`, `participantCode` | Ligar a autorização às sessões e a quem as conduz |
| Nome do responsável e parentesco | Provar quem autorizou: a prova cabe a quem coleta (LGPD, art. 8º, § 2º) |
| Versão, idioma e hash do termo | Provar qual texto foi aceito |
| Data do aceite e forma (tela ou papel) | Provar quando e como |
| Concordância da criança: sim, não ou não foi possível perguntar | Respeitar a vontade dela |
| Data da retirada | Parar a coleta |
| Hash do código do responsável | Permitir a retirada sem criar conta |

### O que nunca será coletado
Nome, foto, voz, imagem da câmera, data de nascimento, idade, gênero, diagnóstico, escola, cidade, localização, IP, modelo do aparelho e identificador de navegador. Também **não haverá campo de texto livre** nas sessões: é onde nomes e diagnósticos acabam escritos.

Se a pesquisa precisar de faixa etária ou diagnóstico, isso fica no protocolo aprovado pelo CEP, fora do ContAR.

## 3. A criança é um código, e isso não é anonimato

O pedido fala em anonimização. O que o código faz é **pseudonimização**: o nome some, mas quem conduz a sessão sabe quem é "K7M4". Enquanto alguém puder fazer essa ligação, os dados continuam sendo pessoais e protegidos pela LGPD (arts. 12 e 13, § 4º).

Eles também devem ser tratados como **dados sensíveis**. Ninguém escreve "autismo" no sistema, mas usar uma história feita para crianças com TEA, em modo calmo, pode revelar isso (art. 11, § 1º).

Por isso:
- **O sistema sorteia o código** (ex.: `K7M4`), em vez de aceitar um apelido digitado. Um apelido costuma ser o nome ou algo que a turma reconhece.
- **A lista "código ↔ criança" fica fora do ContAR**, em papel ou arquivo de quem conduz. O termo e a tela explicam isso.
- **O nome do responsável fica em outra coleção**, cifrado, com a chave só no servidor. Ele nunca aparece nas sessões nem na exportação de dados de pesquisa.
- **O código não entra em endereços (URLs) nem em logs do servidor**, onde ficaria junto do IP.
- **Só é anônimo o que for agregado**, como "8 de 12 sessões chegaram ao fim". Resultados divulgados devem evitar grupos com menos de 5 crianças.

## 4. Base legal e consentimento

### Base legal
**Consentimento específico e em destaque de um dos pais ou do responsável legal** (LGPD, art. 14, § 1º, e art. 11, I).

A ANPD admite outras bases para dados de crianças, desde que prevaleça o melhor interesse delas (Enunciado CD/ANPD nº 1/2023). Ainda assim, o consentimento é a escolha mais protetora aqui: a coleta é opcional, e a história funciona igual sem ela. Recusar não tira nenhum recurso (art. 14, § 4º).

### Termo, versão 1.0

> **Autorização para registrar o uso de histórias**
>
> **Quem pede:** [nome e instituição de quem conduz], com a plataforma ContAR (CIn/UFPE).
> **Contato:** [e-mail de quem conduz] ou jlcf@cin.ufpe.br
>
> **Para quê:** entender como a criança acompanha as histórias e melhorar o ritmo, os ajustes e os recursos de acessibilidade. [Se for pesquisa: título do estudo e número de aprovação do CEP.]
>
> **O que será registrado:** a história usada, o dia e a hora aproximada, a duração, as cenas vistas, as pausas, as repetições e os ajustes escolhidos, como o modo calmo.
>
> **O que não será registrado:** nome, foto, voz, imagem da câmera, data de nascimento ou diagnóstico da criança. Ela aparece como um código sorteado, por exemplo K7M4. Quem conduz a atividade sabe a quem o código pertence.
>
> **Atenção:** como as histórias podem ter sido feitas para crianças com autismo, esses registros podem indicar uma informação de saúde. Por isso são tratados com proteção maior.
>
> **Seu nome** será guardado, protegido e separado, só para comprovar esta autorização.
>
> **Quem pode ver:** quem conduz a atividade. A equipe técnica do ContAR só acessa se for necessário para manter ou corrigir o sistema. Não vendemos, não usamos em publicidade e não repassamos os registros a outras pessoas. Resultados divulgados não identificam ninguém.
>
> **Onde ficam e por quanto tempo:** em banco de dados no Brasil, por [6 meses] após cada sessão. Depois são apagados. [Se for pesquisa: 5 anos após o fim do estudo, como manda a lei.]
>
> **A participação é voluntária.** Se você não autorizar, a criança usa as histórias do mesmo jeito.
>
> **Você pode mudar de ideia quando quiser, de graça e sem explicar.** Com o código do responsável que você vai receber, é possível ver, baixar e apagar os registros ou retirar esta autorização. Também pode pedir a quem conduz ou pelo e-mail acima.
>
> ☐ **Sou mãe, pai ou responsável legal e autorizo o registro descrito acima.**
> ☐ **Autorizo, em especial, o uso dos registros que possam indicar informação de saúde.**
>
> Nome: ____________  Parentesco: ____________

As duas caixas vêm desmarcadas e são obrigatórias para registrar. O termo não terá "aceito tudo".

### Para a criança
Lido em voz alta, com figuras:

> "Posso anotar como você usa a história? Eu anoto quando você para, volta e continua. Não anoto seu nome nem tiro foto. Se não quiser, tudo bem, a história é a mesma. Se mudar de ideia, é só falar ou apertar aqui."

**Se a criança disser não, não se registra**, mesmo com a autorização do responsável. Sinais de desconforto valem como não. Em pesquisa, esse passo é o termo de assentimento (Lei 14.874/2024).

### Como registrar
1. O dono da história abre "Nova participante" e o sistema sorteia o código.
2. O responsável lê o termo na tela, no próprio idioma, marca as duas caixas e escreve nome e parentesco. Se o termo for em papel, quem conduz marca "assinado em papel" e guarda o original.
3. Quem conduz confirma: "Conferi que esta pessoa é responsável pela criança". Esse é o esforço razoável de verificação do art. 14, § 5º; a coleta é presencial, então não pedimos documento nem CPF.
4. O sistema mostra **uma única vez** o código do responsável, para imprimir ou fotografar.

Mudou o texto do termo? A versão nova exige novo aceite; sem ele, a coleta para.

### Como retirar
- **Pelo responsável:** na página "Minha autorização", com o código, sem criar conta.
- **Por quem conduz:** um botão na participante, quando o pedido for verbal.

A tela oferece duas opções: **parar e apagar tudo** (já marcada) ou **só parar**. A coleta para na hora, inclusive em sessão aberta: o servidor confere o consentimento a cada envio.

## 5. Quanto tempo guardar

| Dado | Uso comum | Pesquisa com CEP |
|---|---|---|
| Sessões | 6 meses após a sessão, com exclusão automática | 5 anos após o fim do estudo (Lei 14.874/2024, art. 51), ou outro prazo autorizado pelo CEP |
| Consentimento ativo | Enquanto houver sessões | O mesmo |
| Consentimento retirado ou vencido | O nome é apagado. Restam, por 5 anos, versão do termo, datas e forma do aceite, sem o código da criança | Conforme o protocolo |
| Participante sem sessões | Apagada após 6 meses | Conforme o protocolo |

**Ponto de conflito:** em pesquisa, a guarda de 5 anos pode limitar a exclusão pedida pelo responsável. Isso precisa ser resolvido com o CEP e estar escrito no termo **antes** da coleta. O sistema não vai decidir isso sozinho.

## 6. Exclusão e exportação

| Quem pede | O que acontece |
|---|---|
| Responsável, com o código | Vê, baixa ou apaga tudo da criança |
| Dono da história | Apaga uma sessão, uma participante ou todas |
| Dono apaga a história | As sessões dela são apagadas, com aviso antes |
| Dono apaga a conta | Sessões, participantes e consentimentos são apagados |

- **A exclusão é imediata e definitiva** no banco. Se um dia houver cópia de segurança, ela deve expirar em até 30 dias, e o termo dirá isso.
- **Exportação para o dono:** CSV e JSON, só com códigos, sem nome de responsável. A tela avisa que o arquivo baixado passa a ser responsabilidade de quem baixou.
- **Exportação para o responsável:** JSON e uma versão legível, só da própria criança, com o termo aceito.
- **O sistema registra** quem exportou ou apagou, e quando, sem copiar o conteúdo.

## 7. Quem pode ver

| Dado | Dono da história | Responsável, com o código | Outras contas e público | Equipe técnica |
|---|---|---|---|---|
| Sessões e eventos | Só das próprias histórias | Só da criança | Não | Só para manutenção |
| Código da criança | Sim | Sim | Não | Só para manutenção |
| Nome do responsável | Sim, ao abrir o consentimento | O próprio | Não | Cifrado no banco |
| Código do responsável | Não, só na criação | Sim | Não | Só o hash |
| Quem é a criança | Sabe por fora do sistema | Sabe | Não | Não |

- Quem pede uma sessão alheia recebe a mesma resposta de "não existe".
- Os dados ficam no **MongoDB Atlas, região São Paulo**, e o servidor do site, da Hostinger, também fica em São Paulo (conferidos em 21/12/2026). Se um deles mudar de país, o termo precisa informar.
- Sessões não passam por Cloudinary, Azure, OpenAI ou Avaturn.

## 8. Riscos e proteções

| Risco | Proteção |
|---|---|
| Alguém reconhecer a criança pelo código e horário | Código sorteado, hora arredondada, nenhum texto livre |
| Vazamento do banco | Nome cifrado, chave fora do banco, prazo curto de guarda |
| Conta do dono invadida | Só códigos nas sessões e nas exportações |
| Gravar sem autorização | O servidor recusa sessão ou evento sem consentimento ativo; há teste para isso |
| Criança usando o aparelho com a conta do dono aberta | Durante a sessão, os links para o editor, a conta e a lista somem da tela da história. Não é um bloqueio: o botão de sair da RA e o endereço do navegador continuam ali, então quem conduz deve ficar por perto |
| Eventos esquecidos no aparelho | Ficam só na memória. Sem internet, perde-se o trecho, em vez de guardá-lo no aparelho |
| Qualquer conta coletar dados de crianças sem preparo | Recurso liberado conta por conta (decisão 1) |

**Se houver vazamento** com risco relevante: comunicar à ANPD e aos responsáveis em até 3 dias úteis (Resolução CD/ANPD nº 15/2024). Quem aciona e com qual contato precisa estar definido antes da primeira coleta.

A página de Privacidade foi atualizada com as sessões registradas.

**Fora do código, antes da coleta:** um relatório de impacto (RIPD) curto, com base nesta seção, e verificar com a UFPE as obrigações do ECA Digital (Lei 15.211/2025, em vigor desde 17/03/2026). Não consegui consultar o texto oficial dessa lei.

## 9. Decisões

Aprovadas em 21/12/2026: 1, 4, 5, 6, 7 e 8, como recomendado. Em aberto: 2 e 3.

| # | Decisão | Recomendação |
|---|---|---|
| 1 | Quem pode registrar sessões? | Só contas liberadas por você. Aberto a todos, qualquer pessoa coletaria dados de crianças pelo ContAR |
| 2 | Os dados serão usados em pesquisa? | Se sim, submeter ao CEP antes; o termo e os prazos mudam |
| 3 | Quem responde legalmente (controlador)? | Definir com o orientador: você, o CIn/UFPE ou quem conduz a sessão |
| 4 | Apelido ou código? | Código sorteado |
| 5 | Por quanto tempo guardar no uso comum? | 6 meses |
| 6 | Horário completo ou arredondado? | Arredondado para a hora |
| 7 | Guardar o nome do responsável no sistema? | Sim, cifrado. Alternativa mais protetora: só em papel, com uma referência no sistema |
| 8 | Página do responsável com código próprio? | Sim. É um acréscimo ao seu pedido, para a retirada não depender de quem coleta |

As decisões 2 e 3 não impediram o código, mas **impedem a coleta**.

## 10. Como ligar

O recurso vem desligado. Para ligar, no `backend/.env` do servidor:
- ~~`SESSION_RECORDING_EMAILS`~~: não é mais lido. Desde a sessão mediada ([mediacao.md](mediacao.md), seção 6), quem registra é um mediador de um grupo, e só por um QR code de uso único. As rotas desta etapa que criavam autorizações e sessões por história foram removidas; as que leem, exportam, apagam e retiram o que já foi gravado continuam.
- `CONSENT_SECRET`: 32 caracteres ou mais (ex.: `openssl rand -hex 32`). Cifra o nome do responsável. **Guarde uma cópia fora do servidor:** se ela se perder, os nomes ficam ilegíveis e os códigos dos responsáveis param de funcionar.

O texto do termo fica em `backend/consent/terms.js`. Uma versão publicada nunca é editada: mudança de texto é versão nova, e o registro só volta depois de novo aceite.

## 11. Fontes

- [LGPD, Lei 13.709/2018, texto atualizado](https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html): arts. 8º, 11, 12, 13, 14 e 16
- [Lei 14.874/2024, pesquisa com seres humanos](https://www2.camara.leg.br/legin/fed/lei/2024/lei-14874-28-maio-2024-795693-normaatualizada-pl.html): arts. 2º, 6º e 51
- [Enunciado CD/ANPD nº 1/2023](https://www.machadomeyer.com.br/pt/inteligencia-juridica/publicacoes-ij/direito-digital/nova-regra-de-tratamento-de-dados-de-criancas-e-adolescentes) (comentário; não li o original)
- [Resolução CD/ANPD nº 15/2024](https://www.normasbrasil.com.br/norma/?id=458235), incidentes de segurança (consultada por resumo)
- [ECA Digital em vigor](https://www12.senado.leg.br/noticias/materias/2026/03/17/eca-digital-para-protecao-on-line-de-criancas-e-adolescentes-entra-em-vigor), Agência Senado
