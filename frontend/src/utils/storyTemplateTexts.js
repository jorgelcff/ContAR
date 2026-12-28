// The words of the templates (storyTemplates.js), apart from the interface's:
// they are what a child hears, and are to be read as a whole by a specialist.
//
// The rules are those the AI follows (backend/utils/storyScript.js): every answer
// is a valid thing to do, sentences are short and literal, what is said aloud is
// in quotation marks, nobody's reaction is promised, and the ending is true after
// any answer. And nothing says whether who speaks is a boy or a girl, so another
// character can tell the same story.
//
//   opening, ending: [title, text]   answers: [label, words to find its picture, title, text]
const pt = {
  join: {
    name: 'Entrar numa brincadeira', practises: 'Pedir para brincar junto, ou olhar antes.',
    opening: ['O recreio', 'Oi! Meu nome é Bia. É hora do recreio. Três crianças jogam bola, e eu quero jogar também.'],
    question: 'O que eu posso fazer?',
    answers: [
      ['Perguntar se posso jogar', 'perguntar', 'Eu pergunto', 'Eu chego perto e digo: “Posso jogar também?” As crianças podem dizer sim. Também podem dizer: “Espera um pouco.”'],
      ['Olhar o jogo primeiro', 'olhar', 'Eu olho o jogo', 'Eu fico perto e olho o jogo por um tempo. Eu descubro quais são as regras.'],
      ['Brincar de outra coisa', 'brincar', 'Outra brincadeira', 'Eu pego outra bola. Eu brinco do outro lado do parquinho.'],
    ],
    ending: ['Fim do recreio', 'O sinal toca. O recreio acabou, e eu volto para a sala.'],
  },
  noise: {
    name: 'Dizer que algo incomoda', practises: 'Avisar sobre o barulho, usar um abafador ou pedir uma pausa.',
    opening: ['Muito barulho', 'Oi! Meu nome é Davi. Eu estou na sala de aula. O barulho está alto, e isso me incomoda.'],
    question: 'O que eu posso fazer?',
    answers: [
      ['Falar com a professora', 'falar', 'Eu falo', 'Eu digo para a professora: “O barulho está me incomodando.” Agora ela sabe o que eu estou sentindo.'],
      ['Usar o abafador de ouvido', 'fones de ouvido', 'O abafador', 'Eu pego o abafador na mochila e coloco nos ouvidos. O som fica mais baixo.'],
      ['Pedir uma pausa', 'descansar', 'A pausa', 'Eu digo: “Eu preciso de uma pausa.” A professora me mostra onde eu posso ficar.'],
    ],
    ending: ['Fim da aula', 'A aula termina. Eu guardo o meu caderno na mochila.'],
  },
  return: {
    name: 'Pedir algo de volta', practises: 'Pedir o que é seu, combinar a vez ou chamar alguém.',
    opening: ['O lápis azul', 'Oi! Meu nome é Nina. É hora de desenhar. Um colega está usando o meu lápis azul, e eu preciso dele.'],
    question: 'O que eu posso fazer?',
    answers: [
      ['Pedir o lápis', 'pedir', 'Eu peço', 'Eu digo: “Esse lápis é meu. Você pode me devolver?” O colega pode devolver agora. Também pode dizer: “Já estou terminando.”'],
      ['Combinar a vez', 'esperar', 'Cada um na sua vez', 'Eu digo: “Você termina esse desenho e depois me devolve?” Enquanto isso, eu pinto com o lápis verde.'],
      ['Chamar a professora', 'professora', 'Eu chamo', 'Eu digo para a professora: “O meu lápis está com ele, e eu preciso usar.” Nós três conversamos.'],
    ],
    ending: ['O desenho', 'A hora de desenhar termina. Eu coloco o meu nome na folha.'],
  },
  decline: {
    name: 'Recusar um convite', practises: 'Dizer não, propor outra coisa ou deixar para outro dia.',
    opening: ['O convite', 'Oi! Meu nome é Leo. Eu estou em casa. Minha prima me chama para brincar de pega-pega, e eu não quero.'],
    question: 'O que eu posso dizer?',
    answers: [
      ['Dizer que não quero', 'não', 'Eu digo não', 'Eu digo: “Eu não quero brincar de pega-pega.” Minha prima ouve. Ela vai brincar no quintal.'],
      ['Propor outra brincadeira', 'blocos de montar', 'Outra ideia', 'Eu digo: “Pega-pega não. Quer montar blocos?” Ela pode dizer sim. Ela também pode dizer não.'],
      ['Deixar para outro dia', 'calendário', 'Outro dia', 'Eu digo: “Hoje não. Pode ser amanhã?” Minha prima olha o calendário comigo.'],
    ],
    ending: ['Hora do lanche', 'É hora do lanche. Eu lavo as mãos e vou para a mesa.'],
  },
  help: {
    name: 'Pedir ajuda', practises: 'Pedir ajuda a alguém ou tentar de outro jeito.',
    opening: ['O pote fechado', 'Oi! Meu nome é Rafael. É hora do almoço no trabalho. Eu não consigo abrir o meu pote de comida.'],
    question: 'O que eu posso fazer?',
    answers: [
      ['Pedir ajuda a um colega', 'ajudar', 'Eu peço ajuda', 'Eu digo para um colega: “Você pode me ajudar a abrir este pote?” Ele segura o pote e tenta abrir.'],
      ['Tentar de outro jeito', 'abrir', 'Outro jeito', 'Eu seguro a tampa com um pano. Eu tento abrir de novo, devagar.'],
      ['Procurar outra comida', 'comida', 'Outra comida', 'Eu guardo o pote. Eu pego uma banana e um pão.'],
    ],
    ending: ['Fim do almoço', 'A hora do almoço termina. Eu limpo a mesa e volto para o trabalho.'],
  },
  greet: {
    name: 'Responder a um cumprimento', practises: 'Falar oi, acenar ou mostrar que prefere não conversar.',
    opening: ['Na clínica', 'Oi! Meu nome é Clara. Eu estou na clínica e espero a minha consulta. Uma pessoa que trabalha aqui me diz: “Bom dia!”'],
    question: 'Como eu posso responder?',
    answers: [
      ['Dizer “bom dia”', 'bom dia', 'Eu respondo', 'Eu digo: “Bom dia!” A pessoa pode perguntar o meu nome.'],
      ['Acenar com a mão', 'acenar', 'Eu aceno', 'Eu levanto a mão e aceno. Acenar também é um jeito de responder.'],
      ['Dizer que quero silêncio', 'silêncio', 'O silêncio', 'Eu digo: “Bom dia. Agora eu prefiro ficar em silêncio.” Eu espero sem conversar.'],
    ],
    ending: ['A minha vez', 'Chamam o meu nome. Eu entro na sala para a minha consulta.'],
  },
};

const en = {
  join: {
    name: 'Joining a game', practises: 'Asking to play too, or watching first.',
    opening: ['Playtime', 'Hi! My name is Ruby. It is playtime. Three children are playing ball, and I want to play too.'],
    question: 'What can I do?',
    answers: [
      ['Ask if I can play', 'ask', 'I ask', 'I go near them and say: “Can I play too?” The children may say yes. They may also say: “Wait a little.”'],
      ['Watch the game first', 'watch', 'I watch the game', 'I stay near and watch the game for a while. I find out what the rules are.'],
      ['Play something else', 'play', 'Another game', 'I get another ball. I play on the other side of the playground.'],
    ],
    ending: ['Playtime ends', 'The bell rings. Playtime is over, and I go back to the classroom.'],
  },
  noise: {
    name: 'Saying that something bothers me', practises: 'Telling someone about the noise, using ear defenders or asking for a break.',
    opening: ['A lot of noise', 'Hi! My name is Sam. I am in the classroom. The noise is loud, and it bothers me.'],
    question: 'What can I do?',
    answers: [
      ['Tell the teacher', 'talk', 'I tell her', 'I say to the teacher: “The noise is bothering me.” Now she knows how I feel.'],
      ['Use my ear defenders', 'headphones', 'The ear defenders', 'I take the ear defenders out of my backpack and put them on. The sound gets quieter.'],
      ['Ask for a break', 'rest', 'The break', 'I say: “I need a break.” The teacher shows me where I can stay.'],
    ],
    ending: ['The lesson ends', 'The lesson ends. I put my notebook in my backpack.'],
  },
  return: {
    name: 'Asking for something back', practises: 'Asking for what is mine, agreeing on turns or calling someone.',
    opening: ['The blue pencil', 'Hi! My name is Nora. It is drawing time. A classmate is using my blue pencil, and I need it.'],
    question: 'What can I do?',
    answers: [
      ['Ask for the pencil', 'ask for', 'I ask', 'I say: “That pencil is mine. Can you give it back?” My classmate may give it back now. He may also say: “I am almost done.”'],
      ['Agree on turns', 'wait', 'Taking turns', 'I say: “Can you finish that drawing and then give it back?” Meanwhile, I colour with the green pencil.'],
      ['Call the teacher', 'teacher', 'I call her', 'I say to the teacher: “He has my pencil, and I need to use it.” The three of us talk.'],
    ],
    ending: ['The drawing', 'Drawing time ends. I write my name on the sheet.'],
  },
  decline: {
    name: 'Turning down an invitation', practises: 'Saying no, suggesting something else or leaving it for another day.',
    opening: ['The invitation', 'Hi! My name is Leo. I am at home. My cousin asks me to play tag, and I do not want to.'],
    question: 'What can I say?',
    answers: [
      ['Say I do not want to', 'no', 'I say no', 'I say: “I do not want to play tag.” My cousin hears me. She goes to play in the yard.'],
      ['Suggest another game', 'building blocks', 'Another idea', 'I say: “Not tag. Do you want to build with blocks?” She may say yes. She may also say no.'],
      ['Leave it for another day', 'calendar', 'Another day', 'I say: “Not today. Can it be tomorrow?” My cousin looks at the calendar with me.'],
    ],
    ending: ['Snack time', 'It is snack time. I wash my hands and go to the table.'],
  },
  help: {
    name: 'Asking for help', practises: 'Asking someone for help or trying another way.',
    opening: ['The closed jar', 'Hi! My name is Owen. It is lunchtime at work. I cannot open my food jar.'],
    question: 'What can I do?',
    answers: [
      ['Ask a co-worker for help', 'help', 'I ask for help', 'I say to a co-worker: “Can you help me open this jar?” He holds the jar and tries to open it.'],
      ['Try another way', 'open', 'Another way', 'I hold the lid with a cloth. I try to open it again, slowly.'],
      ['Find other food', 'food', 'Other food', 'I put the jar away. I get a banana and some bread.'],
    ],
    ending: ['Lunch ends', 'Lunchtime ends. I clean the table and go back to work.'],
  },
  greet: {
    name: 'Answering a greeting', practises: 'Saying hello, waving or showing that I would rather not talk.',
    opening: ['At the clinic', 'Hi! My name is Maya. I am at the clinic, waiting for my appointment. A person who works here says to me: “Good morning!”'],
    question: 'How can I answer?',
    answers: [
      ['Say “good morning”', 'good morning', 'I answer', 'I say: “Good morning!” The person may ask my name.'],
      ['Wave my hand', 'wave', 'I wave', 'I raise my hand and wave. Waving is also a way to answer.'],
      ['Say I want quiet', 'silence', 'Quiet', 'I say: “Good morning. I would rather be quiet now.” I wait without talking.'],
    ],
    ending: ['My turn', 'Someone calls my name. I go into the room for my appointment.'],
  },
};

const es = {
  join: {
    name: 'Entrar en un juego', practises: 'Pedir jugar también, o mirar antes.',
    opening: ['El recreo', '¡Hola! Me llamo Alma. Es la hora del recreo. Tres niños juegan a la pelota, y yo quiero jugar también.'],
    question: '¿Qué puedo hacer?',
    answers: [
      ['Preguntar si puedo jugar', 'preguntar', 'Pregunto', 'Me acerco y digo: “¿Puedo jugar también?” Pueden decir que sí. También pueden decir: “Espera un poco.”'],
      ['Mirar el juego primero', 'mirar', 'Miro el juego', 'Me quedo cerca y miro el juego un rato. Descubro cuáles son las reglas.'],
      ['Jugar a otra cosa', 'jugar', 'Otro juego', 'Tomo otra pelota. Juego al otro lado del parque.'],
    ],
    ending: ['Fin del recreo', 'Suena el timbre. El recreo terminó, y vuelvo al aula.'],
  },
  noise: {
    name: 'Decir que algo me molesta', practises: 'Avisar del ruido, usar protectores de oídos o pedir una pausa.',
    opening: ['Mucho ruido', '¡Hola! Me llamo Mateo. Estoy en el aula. El ruido está fuerte, y eso me molesta.'],
    question: '¿Qué puedo hacer?',
    answers: [
      ['Hablar con la maestra', 'hablar', 'Hablo', 'Le digo a la maestra: “El ruido me está molestando.” Ahora ella sabe lo que siento.'],
      ['Usar los protectores de oídos', 'auriculares', 'Los protectores', 'Saco los protectores de la mochila y me los pongo. El sonido baja.'],
      ['Pedir una pausa', 'descansar', 'La pausa', 'Digo: “Necesito una pausa.” La maestra me muestra dónde puedo estar.'],
    ],
    ending: ['Fin de la clase', 'La clase termina. Guardo mi cuaderno en la mochila.'],
  },
  return: {
    name: 'Pedir algo de vuelta', practises: 'Pedir lo que es mío, acordar turnos o llamar a alguien.',
    opening: ['El lápiz azul', '¡Hola! Me llamo Inés. Es la hora de dibujar. Un compañero está usando mi lápiz azul, y yo lo necesito.'],
    question: '¿Qué puedo hacer?',
    answers: [
      ['Pedir el lápiz', 'pedir', 'Lo pido', 'Digo: “Ese lápiz es mío. ¿Me lo puedes devolver?” Mi compañero puede devolverlo ahora. También puede decir: “Ya casi termino.”'],
      ['Acordar turnos', 'esperar', 'Por turnos', 'Digo: “¿Terminas ese dibujo y después me lo devuelves?” Mientras tanto, pinto con el lápiz verde.'],
      ['Llamar a la maestra', 'maestra', 'La llamo', 'Le digo a la maestra: “Él tiene mi lápiz, y yo necesito usarlo.” Hablamos los tres.'],
    ],
    ending: ['El dibujo', 'La hora de dibujar termina. Escribo mi nombre en la hoja.'],
  },
  decline: {
    name: 'Rechazar una invitación', practises: 'Decir que no, proponer otra cosa o dejarlo para otro día.',
    opening: ['La invitación', '¡Hola! Me llamo Hugo. Estoy en casa. Mi prima me invita a jugar a las atrapadas, y yo no quiero.'],
    question: '¿Qué puedo decir?',
    answers: [
      ['Decir que no quiero', 'no', 'Digo que no', 'Digo: “No quiero jugar a las atrapadas.” Mi prima me oye. Ella se va a jugar al patio.'],
      ['Proponer otro juego', 'bloques', 'Otra idea', 'Digo: “A las atrapadas no. ¿Quieres armar bloques?” Ella puede decir que sí. También puede decir que no.'],
      ['Dejarlo para otro día', 'calendario', 'Otro día', 'Digo: “Hoy no. ¿Puede ser mañana?” Mi prima mira el calendario conmigo.'],
    ],
    ending: ['La merienda', 'Es la hora de la merienda. Me lavo las manos y voy a la mesa.'],
  },
  help: {
    name: 'Pedir ayuda', practises: 'Pedir ayuda a alguien o intentar de otra manera.',
    opening: ['El frasco cerrado', '¡Hola! Me llamo Pablo. Es la hora del almuerzo en el trabajo. No puedo abrir mi frasco de comida.'],
    question: '¿Qué puedo hacer?',
    answers: [
      ['Pedir ayuda a un compañero', 'ayudar', 'Pido ayuda', 'Le digo a un compañero: “¿Me puedes ayudar a abrir este frasco?” Él toma el frasco e intenta abrirlo.'],
      ['Intentar de otra manera', 'abrir', 'Otra manera', 'Sujeto la tapa con un paño. Intento abrirlo otra vez, despacio.'],
      ['Buscar otra comida', 'comida', 'Otra comida', 'Guardo el frasco. Tomo un plátano y un pan.'],
    ],
    ending: ['Fin del almuerzo', 'La hora del almuerzo termina. Limpio la mesa y vuelvo al trabajo.'],
  },
  greet: {
    name: 'Responder a un saludo', practises: 'Saludar, mover la mano o decir que prefiero no conversar.',
    opening: ['En la clínica', '¡Hola! Me llamo Elena. Estoy en la clínica y espero mi consulta. Una persona que trabaja aquí me dice: “¡Buenos días!”'],
    question: '¿Cómo puedo responder?',
    answers: [
      ['Decir “buenos días”', 'buenos días', 'Respondo', 'Digo: “¡Buenos días!” La persona puede preguntar mi nombre.'],
      ['Saludar con la mano', 'saludar', 'Con la mano', 'Levanto la mano y saludo. Saludar con la mano también es una forma de responder.'],
      ['Decir que quiero silencio', 'silencio', 'El silencio', 'Digo: “Buenos días. Ahora prefiero estar en silencio.” Espero sin conversar.'],
    ],
    ending: ['Mi turno', 'Alguien dice mi nombre. Entro en la sala para mi consulta.'],
  },
};

const fr = {
  join: {
    name: 'Entrer dans un jeu', practises: 'Demander à jouer aussi, ou regarder d’abord.',
    opening: ['La récréation', 'Bonjour ! Je m’appelle Léa. C’est la récréation. Trois enfants jouent au ballon, et je veux jouer aussi.'],
    question: 'Qu’est-ce que je peux faire ?',
    answers: [
      ['Demander si je peux jouer', 'demander', 'Je demande', 'Je m’approche et je dis : « Je peux jouer aussi ? » Les enfants peuvent dire oui. Ils peuvent aussi dire : « Attends un peu. »'],
      ['Regarder le jeu d’abord', 'regarder', 'Je regarde le jeu', 'Je reste près du jeu et je le regarde un moment. Je découvre les règles.'],
      ['Jouer à autre chose', 'jouer', 'Un autre jeu', 'Je prends un autre ballon. Je joue de l’autre côté de la cour.'],
    ],
    ending: ['Fin de la récréation', 'La cloche sonne. La récréation est finie, et je retourne en classe.'],
  },
  noise: {
    name: 'Dire que quelque chose me gêne', practises: 'Parler du bruit, mettre un casque antibruit ou demander une pause.',
    opening: ['Beaucoup de bruit', 'Bonjour ! Je m’appelle Noé. Je suis en classe. Le bruit est fort, et cela me gêne.'],
    question: 'Qu’est-ce que je peux faire ?',
    answers: [
      ['Parler à la maîtresse', 'parler', 'Je parle', 'Je dis à la maîtresse : « Le bruit me gêne. » Maintenant, elle sait ce que je ressens.'],
      ['Mettre mon casque antibruit', 'casque', 'Le casque', 'Je prends le casque dans mon sac et je le mets. Le son devient plus faible.'],
      ['Demander une pause', 'se reposer', 'La pause', 'Je dis : « J’ai besoin d’une pause. » La maîtresse me montre où je peux aller.'],
    ],
    ending: ['Fin de la classe', 'La classe est finie. Je range mon cahier dans mon sac.'],
  },
  return: {
    name: 'Demander qu’on me rende un objet', practises: 'Demander ce qui est à moi, se mettre d’accord ou appeler quelqu’un.',
    opening: ['Le crayon bleu', 'Bonjour ! Je m’appelle Nora. C’est l’heure du dessin. Un camarade utilise mon crayon bleu, et j’en ai besoin.'],
    question: 'Qu’est-ce que je peux faire ?',
    answers: [
      ['Demander le crayon', 'demander', 'Je demande', 'Je dis : « Ce crayon est à moi. Tu peux me le rendre ? » Mon camarade peut le rendre maintenant. Il peut aussi dire : « J’ai presque fini. »'],
      ['Se mettre d’accord', 'attendre', 'Chacun son tour', 'Je dis : « Tu finis ce dessin, et après tu me le rends ? » Pendant ce temps, je colorie avec le crayon vert.'],
      ['Appeler la maîtresse', 'maîtresse', 'J’appelle', 'Je dis à la maîtresse : « Il a mon crayon, et j’en ai besoin. » Nous parlons tous les trois.'],
    ],
    ending: ['Le dessin', 'L’heure du dessin est finie. J’écris mon nom sur la feuille.'],
  },
  decline: {
    name: 'Refuser une invitation', practises: 'Dire non, proposer autre chose ou choisir un autre jour.',
    opening: ['L’invitation', 'Bonjour ! Je m’appelle Léo. Je suis à la maison. Ma cousine m’invite à jouer à chat, et je ne veux pas.'],
    question: 'Qu’est-ce que je peux dire ?',
    answers: [
      ['Dire que je ne veux pas', 'non', 'Je dis non', 'Je dis : « Je ne veux pas jouer à chat. » Ma cousine m’entend. Elle va jouer dans le jardin.'],
      ['Proposer un autre jeu', 'cubes', 'Une autre idée', 'Je dis : « Pas à chat. Tu veux jouer aux cubes ? » Elle peut dire oui. Elle peut aussi dire non.'],
      ['Choisir un autre jour', 'calendrier', 'Un autre jour', 'Je dis : « Pas aujourd’hui. Demain, c’est possible ? » Ma cousine regarde le calendrier avec moi.'],
    ],
    ending: ['Le goûter', 'C’est l’heure du goûter. Je me lave les mains et je vais à table.'],
  },
  help: {
    name: 'Demander de l’aide', practises: 'Demander de l’aide à quelqu’un ou essayer autrement.',
    opening: ['Le bocal fermé', 'Bonjour ! Je m’appelle Paul. C’est l’heure du déjeuner au travail. Je n’arrive pas à ouvrir mon bocal.'],
    question: 'Qu’est-ce que je peux faire ?',
    answers: [
      ['Demander à un collègue', 'aider', 'Je demande de l’aide', 'Je dis à un collègue : « Tu peux m’aider à ouvrir ce bocal ? » Il tient le bocal et essaie de l’ouvrir.'],
      ['Essayer autrement', 'ouvrir', 'Autrement', 'Je tiens le couvercle avec un torchon. J’essaie encore de l’ouvrir, lentement.'],
      ['Chercher autre chose à manger', 'nourriture', 'Un autre repas', 'Je range le bocal. Je prends une banane et du pain.'],
    ],
    ending: ['Fin du déjeuner', 'L’heure du déjeuner est finie. Je nettoie la table et je retourne au travail.'],
  },
  greet: {
    name: 'Répondre à un bonjour', practises: 'Dire bonjour, faire un signe ou dire que je préfère ne pas parler.',
    opening: ['À la clinique', 'Bonjour ! Je m’appelle Alice. Je suis à la clinique et j’attends mon rendez-vous. Une personne qui travaille ici me dit : « Bonjour ! »'],
    question: 'Comment est-ce que je peux répondre ?',
    answers: [
      ['Dire « bonjour »', 'bonjour', 'Je réponds', 'Je dis : « Bonjour ! » La personne peut me demander mon nom.'],
      ['Faire un signe de la main', 'saluer', 'Je fais un signe', 'Je lève la main et je fais un signe. Faire un signe est aussi une façon de répondre.'],
      ['Dire que je veux du calme', 'silence', 'Le calme', 'Je dis : « Bonjour. Je préfère ne pas parler maintenant. » J’attends sans parler.'],
    ],
    ending: ['Mon tour', 'Quelqu’un dit mon nom. J’entre dans la salle pour mon rendez-vous.'],
  },
};

export const TEXTS = { pt, en, es, fr };
