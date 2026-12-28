import { describe, it, expect } from 'vitest';
import { CHARACTERS_WITH_LOW_VOICE, voiceForCharacter } from './characterVoice';
import { FACES } from './faceMood';
import { RULES } from './interactionRules';
import { POSE_GROUPS } from './poseMenu';
import { READY_CHARACTERS, readyModelUrl } from './readyCharacters';
import { PLACES, PROPS, stageFromContent } from './stageSet';
import { isWhole, sceneToSave, scenesOf } from './storyScript';
import { TEXTS } from './storyTemplateTexts';
import { TEMPLATES, about, templateScript } from './storyTemplates';
import { isKnownVoice } from './ttsVoices';

const LANGUAGES = ['pt', 'en', 'es', 'fr'];
const every = LANGUAGES.flatMap((language) => TEMPLATES.map((m) => [m.id, language]));
const url = (id) => readyModelUrl(READY_CHARACTERS.find((c) => c.id === id), 'https://x');

describe.each(every)('the template %s in %s', (id, language) => {
  const script = templateScript(id, language);
  const words = JSON.stringify(TEXTS[language][id]);

  it('is a whole story, within what the server takes', () => {
    expect(isWhole(script)).toBe(true);
    expect(script.answers).toHaveLength(RULES.maxOptions);
    script.answers.forEach((a) => { expect(a.label.length).toBeLessThanOrEqual(RULES.maxLabel); expect(a.picture).toBeTruthy(); expect(a.ref).toMatch(/^\d+$/); });
    scenesOf(script).forEach((s) => { expect(s.text.length).toBeLessThanOrEqual(400); expect(s.title).toBeTruthy(); });
    expect(about(id, language).practises).toBeTruthy();
    expect(words).toBe(words.normalize('NFC'));
  });
  it('judges no answer, neither in words nor by how its scene looks', () => {
    expect(words).not.toMatch(/\b(certo|errado|melhor|pior|parabéns|muito bem|deveria|right|wrong|better|worse|should|must|well done|correcto|mejor|peor|debe|bravo|mieux|pire|faut|doit)\b/i);
    const looks = script.answers.map(({ scene: { stage } }) => [stage.face, stage.shot, stage.place, stage.props]);
    looks.forEach((l) => expect(l).toEqual(looks[0]));
  });
});

describe('the templates', () => {
  it('use only what the editor offers', () => {
    const poses = POSE_GROUPS.flatMap((g) => g.poses.map(([p]) => p));
    for (const m of TEMPLATES) {
      expect(READY_CHARACTERS.some((c) => c.id === m.character)).toBe(true);
      expect(PLACES.some((p) => p.id === m.place)).toBe(true);
      m.props.forEach((p) => expect(PROPS.some((q) => q.id === p.id)).toBe(true));
      scenesOf(templateScript(m.id, 'pt')).forEach(({ stage }) => {
        expect(poses).toContain(stage.posePreset);
        expect(FACES.map((f) => f.id)).toContain(stage.face);
      });
    }
  });
  it('save their place, things, expression and voice with each scene', () => {
    const script = templateScript('join', 'pt');
    const { content } = sceneToSave(script.answers[0].scene, { modelUrl: 'm', language: 'pt', voice: 'v' });
    expect(stageFromContent(content)).toEqual({ place: 'playground', props: [{ id: 'ball', x: -0.75, z: 0.15 }], shot: 'waist' });
    expect(content.avatar).toMatchObject({ face: 'neutral', voices: { pt: 'v' } });
    // A script by the AI saves none of it, as before.
    expect(sceneToSave({ title: 'a', text: 'b' }, { modelUrl: 'm', language: 'pt' }).content).not.toHaveProperty('place');
  });
});

describe('the voice a ready character starts with', () => {
  it('is one we offer, in each language, and not the same for a child, a man and a woman', () => {
    for (const language of LANGUAGES) {
      const voices = ['child-blue-sweater', 'gray-polo', 'gray-tshirt'].map((id) => voiceForCharacter(url(id), language));
      expect(new Set(voices).size).toBe(3);
      voices.forEach((v) => { expect(isKnownVoice(v)).toBe(true); expect(v.startsWith(language)).toBe(true); });
    }
    expect(voiceForCharacter(url('child-orange-tshirt'), 'pt')).toBe('pt-BR-LeticiaNeural:boy');
    expect(voiceForCharacter(url('child-pink-top'), 'pt')).toBe('pt-BR-LeticiaNeural');
    expect(CHARACTERS_WITH_LOW_VOICE).toEqual(['floral-shirt', 'gray-polo', 'white-coat-tie', 'firefighter-uniform', 'building-site-clothes']);
    expect(voiceForCharacter('https://x/mine.glb', 'pt')).toBe(voiceForCharacter(url('white-tshirt'), 'pt'));
  });
});
