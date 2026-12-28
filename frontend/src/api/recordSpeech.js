import { packCues } from '../utils/mouthCues';
import { generateTTS, uploadAudio } from './sceneApi';

/**
 * One text said by a voice of the service, kept: { audioUrl, mouth, sentenceTimeline }.
 * `said`: what was synthesised already in this same go, for a sentence that comes
 * more than once. Each still gets a file of its own, since a scene that lets go of
 * its recording has the server remove it.
 */
export async function recordSpeech(text, voice, said = new Map()) {
  const key = `${voice} ${text}`;
  if (!said.has(key)) said.set(key, generateTTS(text, voice));
  const { audioBase64, visemeTimeline, sentenceTimeline } = await said.get(key);
  const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
  return { audioUrl: await uploadAudio(new Blob([bytes], { type: 'audio/mpeg' })), mouth: packCues(visemeTimeline), sentenceTimeline: sentenceTimeline || [] };
}
