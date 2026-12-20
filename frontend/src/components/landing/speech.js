/**
 * What the landing page's avatar says, one recording per interface language.
 * `sentences` is the audio's real timing as Azure reported it — the same data
 * a story saves — and drives both the captions and the gestures.
 * Generated with the app's own TTS; to change a line, re-record its file.
 */
export const SPEECH = {
  pt: {
    audio: 'landing/fala-pt.mp3',
    sentences: [
      { start: 0.05, end: 1.24, text: "Oi!" },
      { start: 1.24, end: 3.71, text: "Eu sou um narrador do ContAR." },
      { start: 3.71, end: 8.3, text: "Alguém escreveu esta fala, escolheu a minha voz e me colocou aqui." },
      { start: 8.3, end: 10.51, text: "Agora é a sua vez." },
      { start: 10.51, end: 12.91, text: "Que história você quer contar?" },
    ],
  },
  en: {
    audio: 'landing/fala-en.mp3',
    sentences: [
      { start: 0.05, end: 0.66, text: "Hi!" },
      { start: 0.66, end: 2.38, text: "I am a ContAR narrator." },
      { start: 2.38, end: 6.4, text: "Someone wrote these words, chose my voice and put me here." },
      { start: 6.4, end: 7.66, text: "Now it is your turn." },
      { start: 7.66, end: 9.18, text: "What story do you want to tell?" },
    ],
  },
  es: {
    audio: 'landing/fala-es.mp3',
    sentences: [
      { start: 0.05, end: 1.32, text: "Hola!" },
      { start: 1.32, end: 3.67, text: "Soy un narrador de ContAR." },
      { start: 3.67, end: 8.11, text: "Alguien escribió estas palabras, eligió mi voz y me puso aquí." },
      { start: 8.11, end: 10.13, text: "Ahora te toca a ti." },
      { start: 10.13, end: 12.45, text: "Qué historia quieres contar?" },
    ],
  },
  fr: {
    audio: 'landing/fala-fr.mp3',
    sentences: [
      { start: 0.05, end: 1.55, text: "Bonjour !" },
      { start: 1.55, end: 4.04, text: "Je suis un narrateur de ContAR." },
      { start: 4.04, end: 7.92, text: "Quelqu’un a écrit ces mots, a choisi ma voix et m’a placé ici." },
      { start: 7.92, end: 10.21, text: "Maintenant, c’est à vous." },
      { start: 10.21, end: 12.57, text: "Quelle histoire voulez-vous raconter ?" },
    ],
  },
};
