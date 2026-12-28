// The words of the templates (storyTemplates.js), apart from the interface's:
// they are what a child hears, and are to be read as a whole by a specialist.
//
// The rules are those the AI follows (backend/utils/storyScript.js): every answer
// is a valid thing to do, sentences are short and literal, what is said aloud is
// in quotation marks, nobody's reaction is promised, and the ending is true after
// any answer. And nothing says whether who speaks is a boy or a girl, so another
// character can tell the same story.
//
//   opening, ending: [title, text]   answers: [label, words to find other pictures, title, text]
//
// Where two are on stage the text is a list of lines, `other` being what the second
// one says. In quotation marks is what they say to each other; without them, what is
// told to who watches. The other's answer is one of many, and the last line says so.
const other = (text) => ({ other: text });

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
      ['Usar o abafador de ouvido', 'auscultadores', 'O abafador', 'Eu pego o abafador na mochila e coloco nos ouvidos. O som fica mais baixo.'],
      ['Pedir uma pausa', 'descansar', 'A pausa', 'Eu digo: “Eu preciso de uma pausa.” A professora me mostra onde eu posso ficar.'],
    ],
    ending: ['Fim da aula', 'A aula termina. Eu guardo o meu caderno na mochila.'],
  },
  return: {
    name: 'Pedir algo de volta', practises: 'Pedir o que é seu, combinar a vez ou chamar alguém.',
    opening: ['O lápis azul', ['Oi! Meu nome é Nina. É hora de desenhar.', other('“Eu estou pintando o céu com este lápis azul.”'), 'Esse lápis é meu, e eu preciso dele.']],
    question: 'O que eu posso fazer?',
    answers: [
      ['Pedir o lápis', 'devolver', 'Eu peço', ['“Esse lápis é meu. Você pode me devolver?”', other('“Espera um pouco. Eu já estou terminando.”'), 'Outra pessoa pode responder de outro jeito.']],
      ['Combinar a vez', 'esperar', 'Cada um na sua vez', ['“Você termina esse desenho e depois me devolve?”', other('“Tá bom. Falta só o céu.”'), 'Enquanto isso, eu pinto com o lápis verde. Outra pessoa pode responder de outro jeito.']],
      ['Chamar a professora', 'professora', 'Eu chamo', ['Eu digo para a professora: “Este lápis é meu, e eu preciso usar.”', other('“Eu não sabia de quem era o lápis.”'), 'Nós conversamos com a professora. Outra pessoa pode responder de outro jeito.']],
    ],
    ending: ['O desenho', 'A hora de desenhar termina. Eu coloco o meu nome na folha.'],
  },
  decline: {
    name: 'Recusar um convite', practises: 'Dizer não, propor outra coisa ou deixar para outro dia.',
    opening: ['O convite', ['Oi! Meu nome é Leo. Eu estou em casa com a minha prima.', other('“Vamos brincar de pega-pega?”'), 'Eu não quero brincar de pega-pega.']],
    question: 'O que eu posso dizer?',
    answers: [
      ['Dizer que não quero', 'não', 'Eu digo não', ['“Eu não quero brincar de pega-pega.”', other('“Tá bom. Eu vou brincar no quintal.”'), 'Outra pessoa pode responder de outro jeito.']],
      ['Propor outra brincadeira', 'blocos', 'Outra ideia', ['“Pega-pega não. Quer montar blocos?”', other('“Quero montar uma torre.”'), 'Outra pessoa pode responder de outro jeito.']],
      ['Deixar para outro dia', 'calendário', 'Outro dia', ['“Hoje não. Pode ser amanhã?”', other('“Pode. Eu vou marcar no calendário.”'), 'Outra pessoa pode responder de outro jeito.']],
    ],
    ending: ['Hora do lanche', 'É hora do lanche. Eu lavo as mãos e vou para a mesa.'],
  },
  help: {
    name: 'Pedir ajuda', practises: 'Pedir ajuda a alguém ou tentar de outro jeito.',
    opening: ['O pote fechado', ['Oi! Meu nome é Rafael. É hora do almoço no trabalho.', other('“Eu também vou almoçar aqui.”'), 'Eu não consigo abrir o meu pote de comida.']],
    question: 'O que eu posso fazer?',
    answers: [
      ['Pedir ajuda a um colega', 'ajudar', 'Eu peço ajuda', ['“Você pode me ajudar a abrir este pote?”', other('“Posso. Eu vou segurar o pote e tentar abrir.”'), 'Outra pessoa pode responder de outro jeito.']],
      ['Tentar de outro jeito', 'abrir', 'Outro jeito', ['Eu seguro a tampa com um pano. Eu tento abrir de novo, devagar.', other('“Às vezes eu também uso um pano.”')]],
      ['Procurar outra comida', 'comida', 'Outra comida', ['Eu guardo o pote. Eu pego uma banana e um pão.', other('“Eu também trouxe uma banana.”')]],
    ],
    ending: ['Fim do almoço', 'A hora do almoço termina. Eu limpo a mesa e volto para o trabalho.'],
  },
  greet: {
    name: 'Responder a um cumprimento', practises: 'Falar oi, acenar ou mostrar que prefere não conversar.',
    opening: ['Na clínica', ['Oi! Meu nome é Clara. Eu estou na clínica e espero a minha consulta.', other('“Bom dia! Eu trabalho aqui.”'), 'Essa pessoa falou comigo.']],
    question: 'Como eu posso responder?',
    answers: [
      ['Dizer “bom dia”', 'bom dia', 'Eu respondo', ['“Bom dia!”', other('“Qual é o seu nome?”'), '“Meu nome é Clara.”', 'Outra pessoa pode responder de outro jeito.']],
      ['Acenar com a mão', 'olá', 'Eu aceno', ['Eu levanto a mão e aceno. Acenar também é um jeito de responder.', other('“Oi! Você pode esperar aqui.”'), 'Outra pessoa pode responder de outro jeito.']],
      ['Dizer que quero silêncio', 'silêncio', 'O silêncio', ['“Bom dia. Agora eu prefiro ficar em silêncio.”', other('“Tá bom. Eu vou voltar para a minha mesa.”'), 'Eu espero sem conversar. Outra pessoa pode responder de outro jeito.']],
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
    opening: ['The blue pencil', ['Hi! My name is Nora. It is drawing time.', other('“I am colouring the sky with this blue pencil.”'), 'That pencil is mine, and I need it.']],
    question: 'What can I do?',
    answers: [
      ['Ask for the pencil', 'give back', 'I ask', ['“That pencil is mine. Can you give it back?”', other('“Wait a little. I am almost done.”'), 'Another person may answer in another way.']],
      ['Agree on turns', 'wait', 'Taking turns', ['“Can you finish that drawing and then give it back?”', other('“Okay. Only the sky is left.”'), 'Meanwhile, I colour with the green pencil. Another person may answer in another way.']],
      ['Call the teacher', 'teacher', 'I call her', ['I say to the teacher: “This pencil is mine, and I need to use it.”', other('“I did not know whose pencil it was.”'), 'We talk with the teacher. Another person may answer in another way.']],
    ],
    ending: ['The drawing', 'Drawing time ends. I write my name on the sheet.'],
  },
  decline: {
    name: 'Turning down an invitation', practises: 'Saying no, suggesting something else or leaving it for another day.',
    opening: ['The invitation', ['Hi! My name is Leo. I am at home with my cousin.', other('“Do you want to play tag?”'), 'I do not want to play tag.']],
    question: 'What can I say?',
    answers: [
      ['Say I do not want to', 'no', 'I say no', ['“I do not want to play tag.”', other('“Okay. I am going to play in the yard.”'), 'Another person may answer in another way.']],
      ['Suggest another game', 'blocks', 'Another idea', ['“Not tag. Do you want to build with blocks?”', other('“I want to build a tower.”'), 'Another person may answer in another way.']],
      ['Leave it for another day', 'calendar', 'Another day', ['“Not today. Can it be tomorrow?”', other('“Yes. I am going to mark it on the calendar.”'), 'Another person may answer in another way.']],
    ],
    ending: ['Snack time', 'It is snack time. I wash my hands and go to the table.'],
  },
  help: {
    name: 'Asking for help', practises: 'Asking someone for help or trying another way.',
    opening: ['The closed jar', ['Hi! My name is Owen. It is lunchtime at work.', other('“I am going to have lunch here too.”'), 'I cannot open my food jar.']],
    question: 'What can I do?',
    answers: [
      ['Ask a co-worker for help', 'help', 'I ask for help', ['“Can you help me open this jar?”', other('“Yes. I am going to hold the jar and try to open it.”'), 'Another person may answer in another way.']],
      ['Try another way', 'open', 'Another way', ['I hold the lid with a cloth. I try to open it again, slowly.', other('“Sometimes I use a cloth too.”')]],
      ['Find other food', 'food', 'Other food', ['I put the jar away. I get a banana and some bread.', other('“I brought a banana too.”')]],
    ],
    ending: ['Lunch ends', 'Lunchtime ends. I clean the table and go back to work.'],
  },
  greet: {
    name: 'Answering a greeting', practises: 'Saying hello, waving or showing that I would rather not talk.',
    opening: ['At the clinic', ['Hi! My name is Maya. I am at the clinic, waiting for my appointment.', other('“Good morning! I work here.”'), 'This person spoke to me.']],
    question: 'How can I answer?',
    answers: [
      ['Say “good morning”', 'good morning', 'I answer', ['“Good morning!”', other('“What is your name?”'), '“My name is Maya.”', 'Another person may answer in another way.']],
      ['Wave my hand', 'hello', 'I wave', ['I raise my hand and wave. Waving is also a way to answer.', other('“Hi! You can wait here.”'), 'Another person may answer in another way.']],
      ['Say I want quiet', 'silence', 'Quiet', ['“Good morning. I would rather be quiet now.”', other('“Okay. I am going back to my desk.”'), 'I wait without talking. Another person may answer in another way.']],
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
    opening: ['El lápiz azul', ['¡Hola! Me llamo Inés. Es la hora de dibujar.', other('“Estoy pintando el cielo con este lápiz azul.”'), 'Ese lápiz es mío, y yo lo necesito.']],
    question: '¿Qué puedo hacer?',
    answers: [
      ['Pedir el lápiz', 'devolver', 'Lo pido', ['“Ese lápiz es mío. ¿Me lo puedes devolver?”', other('“Espera un poco. Ya casi termino.”'), 'Otra persona puede responder de otra manera.']],
      ['Acordar turnos', 'esperar', 'Por turnos', ['“¿Terminas ese dibujo y después me lo devuelves?”', other('“Está bien. Solo falta el cielo.”'), 'Mientras tanto, pinto con el lápiz verde. Otra persona puede responder de otra manera.']],
      ['Llamar a la maestra', 'maestra', 'La llamo', ['Le digo a la maestra: “Este lápiz es mío, y necesito usarlo.”', other('“Yo no sabía de quién era el lápiz.”'), 'Hablamos con la maestra. Otra persona puede responder de otra manera.']],
    ],
    ending: ['El dibujo', 'La hora de dibujar termina. Escribo mi nombre en la hoja.'],
  },
  decline: {
    name: 'Rechazar una invitación', practises: 'Decir que no, proponer otra cosa o dejarlo para otro día.',
    opening: ['La invitación', ['¡Hola! Me llamo Hugo. Estoy en casa con mi prima.', other('“¿Jugamos a las atrapadas?”'), 'Yo no quiero jugar a las atrapadas.']],
    question: '¿Qué puedo decir?',
    answers: [
      ['Decir que no quiero', 'no', 'Digo que no', ['“No quiero jugar a las atrapadas.”', other('“Está bien. Voy a jugar en el patio.”'), 'Otra persona puede responder de otra manera.']],
      ['Proponer otro juego', 'bloques', 'Otra idea', ['“A las atrapadas no. ¿Quieres armar bloques?”', other('“Quiero armar una torre.”'), 'Otra persona puede responder de otra manera.']],
      ['Dejarlo para otro día', 'calendario', 'Otro día', ['“Hoy no. ¿Puede ser mañana?”', other('“Sí. Voy a marcarlo en el calendario.”'), 'Otra persona puede responder de otra manera.']],
    ],
    ending: ['La merienda', 'Es la hora de la merienda. Me lavo las manos y voy a la mesa.'],
  },
  help: {
    name: 'Pedir ayuda', practises: 'Pedir ayuda a alguien o intentar de otra manera.',
    opening: ['El frasco cerrado', ['¡Hola! Me llamo Pablo. Es la hora del almuerzo en el trabajo.', other('“Yo también voy a almorzar aquí.”'), 'No puedo abrir mi frasco de comida.']],
    question: '¿Qué puedo hacer?',
    answers: [
      ['Pedir ayuda a un compañero', 'ayudar', 'Pido ayuda', ['“¿Me puedes ayudar a abrir este frasco?”', other('“Sí. Voy a sujetar el frasco e intentar abrirlo.”'), 'Otra persona puede responder de otra manera.']],
      ['Intentar de otra manera', 'abrir', 'Otra manera', ['Sujeto la tapa con un paño. Intento abrirlo otra vez, despacio.', other('“A veces yo también uso un paño.”')]],
      ['Buscar otra comida', 'comida', 'Otra comida', ['Guardo el frasco. Tomo un plátano y un pan.', other('“Yo también traje un plátano.”')]],
    ],
    ending: ['Fin del almuerzo', 'La hora del almuerzo termina. Limpio la mesa y vuelvo al trabajo.'],
  },
  greet: {
    name: 'Responder a un saludo', practises: 'Saludar, mover la mano o decir que prefiero no conversar.',
    opening: ['En la clínica', ['¡Hola! Me llamo Elena. Estoy en la clínica y espero mi consulta.', other('“¡Buenos días! Yo trabajo aquí.”'), 'Esta persona me habló.']],
    question: '¿Cómo puedo responder?',
    answers: [
      ['Decir “buenos días”', 'buenos días', 'Respondo', ['“¡Buenos días!”', other('“¿Cómo te llamas?”'), '“Me llamo Elena.”', 'Otra persona puede responder de otra manera.']],
      ['Saludar con la mano', 'hola', 'Con la mano', ['Levanto la mano y saludo. Saludar con la mano también es una forma de responder.', other('“¡Hola! Puedes esperar aquí.”'), 'Otra persona puede responder de otra manera.']],
      ['Decir que quiero silencio', 'silencio', 'El silencio', ['“Buenos días. Ahora prefiero estar en silencio.”', other('“Está bien. Vuelvo a mi escritorio.”'), 'Espero sin conversar. Otra persona puede responder de otra manera.']],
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
      ['Mettre mon casque antibruit', 'écouteurs', 'Le casque', 'Je prends le casque dans mon sac et je le mets. Le son devient plus faible.'],
      ['Demander une pause', 'se reposer', 'La pause', 'Je dis : « J’ai besoin d’une pause. » La maîtresse me montre où je peux aller.'],
    ],
    ending: ['Fin de la classe', 'La classe est finie. Je range mon cahier dans mon sac.'],
  },
  return: {
    name: 'Demander qu’on me rende un objet', practises: 'Demander ce qui est à moi, se mettre d’accord ou appeler quelqu’un.',
    opening: ['Le crayon bleu', ['Bonjour ! Je m’appelle Nora. C’est l’heure du dessin.', other('« Je colorie le ciel avec ce crayon bleu. »'), 'Ce crayon est à moi, et j’en ai besoin.']],
    question: 'Qu’est-ce que je peux faire ?',
    answers: [
      ['Demander le crayon', 'rendre', 'Je demande', ['« Ce crayon est à moi. Tu peux me le rendre ? »', other('« Attends un peu. J’ai presque fini. »'), 'Une autre personne peut répondre autrement.']],
      ['Se mettre d’accord', 'attendre', 'Chacun son tour', ['« Tu finis ce dessin, et après tu me le rends ? »', other('« D’accord. Il reste seulement le ciel. »'), 'Pendant ce temps, je colorie avec le crayon vert. Une autre personne peut répondre autrement.']],
      ['Appeler la maîtresse', 'maîtresse', 'J’appelle', ['Je dis à la maîtresse : « Ce crayon est à moi, et j’en ai besoin. »', other('« Je ne savais pas à qui était le crayon. »'), 'Nous parlons avec la maîtresse. Une autre personne peut répondre autrement.']],
    ],
    ending: ['Le dessin', 'L’heure du dessin est finie. J’écris mon nom sur la feuille.'],
  },
  decline: {
    name: 'Refuser une invitation', practises: 'Dire non, proposer autre chose ou choisir un autre jour.',
    opening: ['L’invitation', ['Bonjour ! Je m’appelle Léo. Je suis à la maison avec ma cousine.', other('« On joue à chat ? »'), 'Je ne veux pas jouer à chat.']],
    question: 'Qu’est-ce que je peux dire ?',
    answers: [
      ['Dire que je ne veux pas', 'non', 'Je dis non', ['« Je ne veux pas jouer à chat. »', other('« D’accord. Je vais jouer dans le jardin. »'), 'Une autre personne peut répondre autrement.']],
      ['Proposer un autre jeu', 'cubes', 'Une autre idée', ['« Pas à chat. Tu veux jouer aux cubes ? »', other('« Je veux construire une tour. »'), 'Une autre personne peut répondre autrement.']],
      ['Choisir un autre jour', 'calendrier', 'Un autre jour', ['« Pas aujourd’hui. Demain, c’est possible ? »', other('« Oui. Je vais le noter sur le calendrier. »'), 'Une autre personne peut répondre autrement.']],
    ],
    ending: ['Le goûter', 'C’est l’heure du goûter. Je me lave les mains et je vais à table.'],
  },
  help: {
    name: 'Demander de l’aide', practises: 'Demander de l’aide à quelqu’un ou essayer autrement.',
    opening: ['Le bocal fermé', ['Bonjour ! Je m’appelle Paul. C’est l’heure du déjeuner au travail.', other('« Moi aussi, je vais déjeuner ici. »'), 'Je n’arrive pas à ouvrir mon bocal.']],
    question: 'Qu’est-ce que je peux faire ?',
    answers: [
      ['Demander à un collègue', 'aider', 'Je demande de l’aide', ['« Tu peux m’aider à ouvrir ce bocal ? »', other('« Oui. Je vais tenir le bocal et essayer de l’ouvrir. »'), 'Une autre personne peut répondre autrement.']],
      ['Essayer autrement', 'ouvrir', 'Autrement', ['Je tiens le couvercle avec un torchon. J’essaie encore de l’ouvrir, lentement.', other('« Moi aussi, j’utilise parfois un torchon. »')]],
      ['Chercher autre chose à manger', 'nourriture', 'Un autre repas', ['Je range le bocal. Je prends une banane et du pain.', other('« Moi aussi, j’ai apporté une banane. »')]],
    ],
    ending: ['Fin du déjeuner', 'L’heure du déjeuner est finie. Je nettoie la table et je retourne au travail.'],
  },
  greet: {
    name: 'Répondre à un bonjour', practises: 'Dire bonjour, faire un signe ou dire que je préfère ne pas parler.',
    opening: ['À la clinique', ['Bonjour ! Je m’appelle Alice. Je suis à la clinique et j’attends mon rendez-vous.', other('« Bonjour ! Je travaille ici. »'), 'Cette personne m’a parlé.']],
    question: 'Comment est-ce que je peux répondre ?',
    answers: [
      ['Dire « bonjour »', 'bonjour', 'Je réponds', ['« Bonjour ! »', other('« Comment vous appelez-vous ? »'), '« Je m’appelle Alice. »', 'Une autre personne peut répondre autrement.']],
      ['Faire un signe de la main', 'salut', 'Je fais un signe', ['Je lève la main et je fais un signe. Faire un signe est aussi une façon de répondre.', other('« Bonjour ! Vous pouvez attendre ici. »'), 'Une autre personne peut répondre autrement.']],
      ['Dire que je veux du calme', 'silence', 'Le calme', ['« Bonjour. Je préfère ne pas parler maintenant. »', other('« D’accord. Je retourne à mon bureau. »'), 'J’attends sans parler. Une autre personne peut répondre autrement.']],
    ],
    ending: ['Mon tour', 'Quelqu’un dit mon nom. J’entre dans la salle pour mon rendez-vous.'],
  },
};

export const TEXTS = { pt, en, es, fr };
