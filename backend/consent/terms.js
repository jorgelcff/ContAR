const crypto = require('crypto');
const { SESSION_MONTHS, PROOF_YEARS } = require('../utils/sessionRetention');

/**
 * The text a guardian accepts, by version. A published version is never
 * edited: consents point at it, and it has to be shown again word for word.
 * Any change of meaning is a new version, which every guardian must accept
 * before recording goes on.
 *
 * It lives in the server and not among the app's translations because the
 * server is what has to prove which text was accepted.
 */
const CURRENT_VERSION = '1.0';
const LANGUAGES = ['pt', 'en', 'es', 'fr'];

const TERMS = {
  '1.0': {
    pt: {
      title: 'Autorização para registrar o uso de histórias',
      sections: [
        ['Quem pede', '{{conductor}}, com a plataforma ContAR (CIn/UFPE). Contato: {{contact}} ou jlcf@cin.ufpe.br'],
        ['Para quê', 'Entender como a criança acompanha as histórias e melhorar o ritmo, os ajustes e os recursos de acessibilidade.'],
        ['O que será registrado', 'A história usada, o dia e a hora aproximada, a duração, as cenas vistas, as pausas, as repetições e os ajustes escolhidos, como o modo calmo.'],
        ['O que não será registrado', 'Nome, foto, voz, imagem da câmera, data de nascimento ou diagnóstico da criança. Ela aparece como um código sorteado, por exemplo K7M4. Quem conduz a atividade sabe a quem o código pertence.'],
        ['Atenção', 'Como as histórias podem ter sido feitas para crianças com autismo, esses registros podem indicar uma informação de saúde. Por isso são tratados com proteção maior.'],
        ['Seu nome', 'Será guardado, protegido e separado, só para comprovar esta autorização.'],
        ['Quem pode ver', 'Quem conduz a atividade. A equipe técnica do ContAR só acessa se for necessário para manter ou corrigir o sistema. Não vendemos, não usamos em publicidade e não repassamos os registros a outras pessoas. Resultados divulgados não identificam ninguém.'],
        ['Onde ficam e por quanto tempo', 'Em banco de dados no Brasil, por {{months}} meses após cada sessão. Depois são apagados. Por {{years}} anos fica só a prova de que houve uma autorização, sem o seu nome e sem o código da criança.'],
        ['A participação é voluntária', 'Se você não autorizar, a criança usa as histórias do mesmo jeito.'],
        ['Você pode mudar de ideia quando quiser', 'De graça e sem explicar. Com o código do responsável que você vai receber, é possível ver, baixar e apagar os registros ou retirar esta autorização. Também pode pedir a quem conduz a atividade ou pelo contato acima.'],
      ],
      checks: [
        'Sou mãe, pai ou responsável legal e autorizo o registro descrito acima.',
        'Autorizo, em especial, o uso dos registros que possam indicar informação de saúde.',
      ],
      child: 'Posso anotar como você usa a história? Eu anoto quando você para, volta e continua. Não anoto seu nome nem tiro foto. Se não quiser, tudo bem, a história é a mesma. Se mudar de ideia, é só falar ou apertar em “Parar de registrar”.',
    },
    en: {
      title: 'Permission to record the use of stories',
      sections: [
        ['Who is asking', '{{conductor}}, using the ContAR platform (CIn/UFPE, Brazil). Contact: {{contact}} or jlcf@cin.ufpe.br'],
        ['What for', 'To understand how the child follows the stories and improve their pace, settings and accessibility features.'],
        ['What will be recorded', 'The story used, the day and approximate time, how long it lasted, the scenes seen, pauses, repeats and the settings chosen, such as calm mode.'],
        ['What will not be recorded', 'The child’s name, photo, voice, camera image, date of birth or diagnosis. The child appears as a randomly drawn code, for example K7M4. The person running the activity knows who the code belongs to.'],
        ['Please note', 'Because the stories may have been made for autistic children, these records may point to health information. They are therefore given greater protection.'],
        ['Your name', 'It will be kept protected and separate, only to prove this permission.'],
        ['Who can see it', 'The person running the activity. ContAR’s technical team only has access when needed to maintain or fix the system. We do not sell the records, use them for advertising or pass them on to others. Published results identify no one.'],
        ['Where and for how long', 'In a database in Brazil, for {{months}} months after each session. Then they are deleted. For {{years}} years only the proof that permission was given is kept, without your name or the child’s code.'],
        ['Taking part is voluntary', 'If you do not give permission, the child uses the stories in just the same way.'],
        ['You can change your mind at any time', 'It is free and you need not explain. With the guardian code you will receive, you can see, download and delete the records or withdraw this permission. You can also ask the person running the activity or use the contact above.'],
      ],
      checks: [
        'I am the mother, father or legal guardian and I authorise the recording described above.',
        'I specifically authorise the use of records that may point to health information.',
      ],
      child: 'Can I note down how you use the story? I note when you stop, go back and carry on. I don’t write your name or take photos. If you don’t want to, that’s fine, the story is the same. If you change your mind, just tell me or press “Stop recording”.',
    },
    es: {
      title: 'Autorización para registrar el uso de historias',
      sections: [
        ['Quién lo pide', '{{conductor}}, con la plataforma ContAR (CIn/UFPE, Brasil). Contacto: {{contact}} o jlcf@cin.ufpe.br'],
        ['Para qué', 'Entender cómo sigue el niño o la niña las historias y mejorar el ritmo, los ajustes y los recursos de accesibilidad.'],
        ['Qué se registrará', 'La historia usada, el día y la hora aproximada, la duración, las escenas vistas, las pausas, las repeticiones y los ajustes elegidos, como el modo tranquilo.'],
        ['Qué no se registrará', 'Nombre, foto, voz, imagen de la cámara, fecha de nacimiento o diagnóstico del niño o la niña. Aparece como un código sorteado, por ejemplo K7M4. Quien dirige la actividad sabe a quién pertenece el código.'],
        ['Atención', 'Como las historias pueden haberse hecho para niños con autismo, estos registros pueden indicar una información de salud. Por eso reciben una protección mayor.'],
        ['Su nombre', 'Se guardará protegido y por separado, solo para demostrar esta autorización.'],
        ['Quién puede verlo', 'Quien dirige la actividad. El equipo técnico de ContAR solo accede si es necesario para mantener o corregir el sistema. No vendemos los registros, no los usamos en publicidad ni los pasamos a otras personas. Los resultados publicados no identifican a nadie.'],
        ['Dónde y por cuánto tiempo', 'En una base de datos en Brasil, durante {{months}} meses después de cada sesión. Luego se borran. Durante {{years}} años queda solo la prueba de que hubo una autorización, sin su nombre y sin el código del niño o la niña.'],
        ['La participación es voluntaria', 'Si no autoriza, el niño o la niña usa las historias de la misma manera.'],
        ['Puede cambiar de idea cuando quiera', 'Es gratis y no hace falta explicarlo. Con el código del responsable que recibirá, puede ver, descargar y borrar los registros o retirar esta autorización. También puede pedirlo a quien dirige la actividad o por el contacto de arriba.'],
      ],
      checks: [
        'Soy madre, padre o responsable legal y autorizo el registro descrito arriba.',
        'Autorizo, en especial, el uso de los registros que puedan indicar información de salud.',
      ],
      child: '¿Puedo anotar cómo usas la historia? Anoto cuándo paras, vuelves y sigues. No anoto tu nombre ni saco fotos. Si no quieres, no pasa nada, la historia es la misma. Si cambias de idea, dímelo o pulsa “Dejar de registrar”.',
    },
    fr: {
      title: 'Autorisation d’enregistrer l’utilisation des histoires',
      sections: [
        ['Qui le demande', '{{conductor}}, avec la plateforme ContAR (CIn/UFPE, Brésil). Contact : {{contact}} ou jlcf@cin.ufpe.br'],
        ['Pourquoi', 'Comprendre comment l’enfant suit les histoires et améliorer le rythme, les réglages et l’accessibilité.'],
        ['Ce qui sera enregistré', 'L’histoire utilisée, le jour et l’heure approximative, la durée, les scènes vues, les pauses, les répétitions et les réglages choisis, comme le mode calme.'],
        ['Ce qui ne sera pas enregistré', 'Le nom, la photo, la voix, l’image de la caméra, la date de naissance ou le diagnostic de l’enfant. L’enfant apparaît sous un code tiré au sort, par exemple K7M4. La personne qui mène l’activité sait à qui appartient le code.'],
        ['Attention', 'Comme les histoires ont pu être faites pour des enfants autistes, ces données peuvent révéler une information de santé. Elles sont donc davantage protégées.'],
        ['Votre nom', 'Il sera conservé, protégé et à part, uniquement pour prouver cette autorisation.'],
        ['Qui peut les voir', 'La personne qui mène l’activité. L’équipe technique de ContAR n’y accède que si c’est nécessaire pour entretenir ou corriger le système. Nous ne vendons pas les données, ne les utilisons pas pour la publicité et ne les transmettons à personne d’autre. Les résultats publiés n’identifient personne.'],
        ['Où et combien de temps', 'Dans une base de données au Brésil, pendant {{months}} mois après chaque séance. Elles sont ensuite effacées. Pendant {{years}} ans, seule reste la preuve qu’une autorisation a existé, sans votre nom ni le code de l’enfant.'],
        ['La participation est volontaire', 'Si vous n’autorisez pas, l’enfant utilise les histoires exactement de la même façon.'],
        ['Vous pouvez changer d’avis à tout moment', 'C’est gratuit et sans justification. Avec le code du responsable que vous recevrez, vous pouvez voir, télécharger et effacer les données ou retirer cette autorisation. Vous pouvez aussi le demander à la personne qui mène l’activité ou au contact ci-dessus.'],
      ],
      checks: [
        'Je suis la mère, le père ou le responsable légal et j’autorise l’enregistrement décrit ci-dessus.',
        'J’autorise en particulier l’utilisation des données pouvant révéler une information de santé.',
      ],
      child: 'Est-ce que je peux noter comment tu utilises l’histoire ? Je note quand tu t’arrêtes, reviens et continues. Je n’écris pas ton nom et je ne prends pas de photo. Si tu ne veux pas, ce n’est pas grave, l’histoire est la même. Si tu changes d’avis, dis-le-moi ou appuie sur « Arrêter d’enregistrer ».',
    },
  },
};

const termLanguage = (language) => {
  const base = String(language || '').toLowerCase().split('-')[0];
  return LANGUAGES.includes(base) ? base : 'pt';
};

/** The exact text, with who is asking filled in. null for a version that never existed. */
function renderTerm({ version = CURRENT_VERSION, language, conductor, contact }) {
  const text = TERMS[version]?.[termLanguage(language)];
  if (!text) return null;
  const values = { conductor, contact, months: SESSION_MONTHS, years: PROOF_YEARS };
  // A function, or a "$&" typed as a name would be read as an instruction.
  const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (_all, name) => String(values[name] ?? ''));
  return {
    version,
    language: termLanguage(language),
    title: text.title,
    sections: text.sections.map(([heading, body]) => ({ heading, body: fill(body) })),
    checks: text.checks,
    child: text.child,
  };
}

const hashTerm = (rendered) => crypto.createHash('sha256').update(JSON.stringify(rendered)).digest('hex');

module.exports = { CURRENT_VERSION, LANGUAGES, TERMS, renderTerm, hashTerm };
