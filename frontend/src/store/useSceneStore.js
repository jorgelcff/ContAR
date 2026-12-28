import { newId } from '../utils/newId';
import { addProp, cleanProp, stageForSave, stageFromContent } from '../utils/stageSet';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  dialogueForSave, editLine, emptyLine, moveLine, newSecond, MAX_LINES,
} from '../utils/dialogueDraft';

const STORE_KEY = 'contar:scene-store';
const LEGACY_AVATAR_KEY = 'avaturn:lastAvatarUrl';

let _hadLocalAvatarOnInit = false;
export function hadLocalAvatarOnInit() {
  const had = _hadLocalAvatarOnInit;
  _hadLocalAvatarOnInit = false;
  return had;
}

function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('blob:')) return '';
  return url;
}

const createAvatarSlice = (set) => ({
  avatarUrl: '',
  transform: { positionX: 0, positionY: 0, positionZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1 },
  posePreset: 'idle',
  animSpeed: 1,
  animLoopOnce: false,
  face: '',
  // Custom .vrma animation for this scene. Lives here rather than in component
  // state so it is saved with the scene like every other avatar setting.
  vrmaUrl: '',
  setAvatarUrl: (url) => set({ avatarUrl: url }),
  setVrmaUrl: (url) => set({ vrmaUrl: url }),
  setTransform: (key, value) =>
    set((state) => ({ transform: { ...state.transform, [key]: value } })),
  setFullTransform: (t) => set({
    transform: { positionX: 0, positionY: 0, positionZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1, ...t },
  }),
  setPosePreset: (preset) => set({ posePreset: preset }),
  setAnimSpeed: (speed) => set({ animSpeed: Math.max(0.1, Math.min(4, Number(speed) || 1)) }),
  setAnimLoopOnce: (v) => set({ animLoopOnce: Boolean(v) }),
  // The feeling on the face, '' for the pose's own (utils/faceMood.js).
  setFace: (face) => set({ face }),
});

const createSpeechSlice = (set, get) => ({
  // ── Narration, per language ─────────────────────────────────────────────
  // `narrations` is the authoritative store: every language the scene has,
  // each with its own text and its own recording. `speechText` and
  // `narrativeAudioUrl` stay as the working copy of whichever language is
  // being edited, so every control that already reads them — the speech
  // bubble, the audio panel, the preview — keeps working untouched.
  narrations: {},
  narrationLanguage: 'pt',  // which language the scene was authored in
  editingLanguage: 'pt',    // which one the Fala tab is pointed at right now

  speechText: '',
  narrativeAudioUrl: '',
  // Real per-sentence audio timing for narrativeAudioUrl (see backend
  // ttsController.buildSentenceTimeline) — the working copy for whichever
  // language the Fala tab is pointed at, mirroring narrativeAudioUrl. Empty
  // for Web Speech API narration or scenes recorded before this existed.
  narrativeSentenceTimeline: [],
  // How narration text is shown over the avatar: 'bubble' | 'subtitle' | 'none'.
  // Persisted per scene so the editor, story viewer and AR all render the same way.
  textDisplayMode: 'bubble',

  setSpeechText: (text) => set((state) => ({
    speechText: text,
    narrations: { ...state.narrations, [state.editingLanguage]: {
      ...(state.narrations[state.editingLanguage] || {}), text,
    } },
  })),
  // `mouth`: when each sound of this recording is said (utils/mouthCues.js).
  // Set with the recording and never apart from it, or a new voice would move
  // the mouth to the old one's sounds.
  setNarrativeAudioUrl: (url, mouth = '') => set((state) => ({
    narrativeAudioUrl: url,
    narrations: { ...state.narrations, [state.editingLanguage]: {
      ...(state.narrations[state.editingLanguage] || {}), audioUrl: url, mouth,
    } },
  })),
  // A freshly generated/regenerated recording invalidates whatever sentence
  // timing the previous one had, so this always replaces rather than merges.
  setNarrativeSentenceTimeline: (timeline) => set((state) => {
    const sentenceTimeline = Array.isArray(timeline) ? timeline : [];
    return {
      narrativeSentenceTimeline: sentenceTimeline,
      narrations: { ...state.narrations, [state.editingLanguage]: {
        ...(state.narrations[state.editingLanguage] || {}), sentenceTimeline,
      } },
    };
  }),
  setTextDisplayMode: (mode) => set({ textDisplayMode: mode }),
  clearSpeech: () => set((state) => ({
    speechText: '',
    narrativeAudioUrl: '',
    narrativeSentenceTimeline: [],
    narrations: { ...state.narrations, [state.editingLanguage]: { text: '', audioUrl: '', sentenceTimeline: [] } },
  })),

  /** Point the Fala tab at another language, loading whatever it already has. */
  setEditingLanguage: (language) => set((state) => {
    const entry = state.narrations[language] || {};
    return {
      editingLanguage: language,
      speechText: entry.text || '',
      narrativeAudioUrl: entry.audioUrl || '',
      narrativeSentenceTimeline: Array.isArray(entry.sentenceTimeline) ? entry.sentenceTimeline : [],
    };
  }),

  /** Which language the scene was authored in; the one everything falls back to. */
  setNarrationLanguage: (language) => set({ narrationLanguage: language }),

  /** Languages this scene actually has something in — drives the editor's chips. */
  filledNarrationLanguages: () => {
    const { narrations } = get();
    return Object.keys(narrations).filter((lang) => {
      const entry = narrations[lang] || {};
      return String(entry.text || '').trim() || String(entry.audioUrl || '').trim();
    });
  },
});

/**
 * Folds the per-language working set back into what the API stores: the
 * authored language as `text`/`audioUrl`, every other language under
 * `translations`. Languages with nothing in them are left out entirely — an
 * empty slot is one the editor happened to open, not a translation.
 */
function buildNarrative(state) {
  const { narrations, narrationLanguage, textDisplayMode } = state;
  const base = narrations[narrationLanguage] || {};
  const translations = {};

  for (const lang of Object.keys(narrations)) {
    if (lang === narrationLanguage) continue;
    const entry = narrations[lang] || {};
    const text = String(entry.text || '');
    const audioUrl = String(entry.audioUrl || '');
    if (!text.trim() && !audioUrl.trim()) continue;
    translations[lang] = { text, audioUrl, mouth: audioUrl ? String(entry.mouth || '') : '' };
  }

  return {
    text: String(base.text || ''),
    audioUrl: String(base.audioUrl || ''),
    mouth: base.audioUrl ? String(base.mouth || '') : '',
    language: narrationLanguage,
    // Real audio timing for THIS recording only — never carried into
    // translations, which are separate recordings with their own timing (or
    // none yet). See backend ttsController.buildSentenceTimeline.
    sentenceTimeline: Array.isArray(base.sentenceTimeline) ? base.sentenceTimeline : [],
    translations,
    displayMode: textDisplayMode || 'bubble',
    bubbleStyle: { color: '#ffffff', fontSize: 14 },
  };
}

// ── A second character and lines in turns (utils/dialogueDraft.js) ─────────
const createDialogueSlice = (set) => ({
  second: null,
  dialogueLines: [],
  // The line whose face is being chosen, by id: the stage shows it meanwhile.
  lineOnStage: null,
  // One map of language → voice per character: the first's, then the second's.
  voices: [{}, {}],
  setSecond: (patch) => set((state) => ({
    second: patch === null ? null : { ...(state.second || newSecond()), ...patch },
  })),
  setSecondTransform: (key, value) => set((state) => (state.second
    ? { second: { ...state.second, transform: { ...state.second.transform, [key]: value } } }
    : {})),
  setVoice: (speaker, language, voice) => set((state) => {
    const voices = [{ ...(state.voices?.[0] || {}) }, { ...(state.voices?.[1] || {}) }];
    voices[speaker === 1 ? 1 : 0][language] = voice;
    return { voices };
  }),
  addLine: (speaker) => set((state) => (state.dialogueLines.length >= MAX_LINES
    ? {}
    : { dialogueLines: [...state.dialogueLines, emptyLine(speaker)] })),
  editLine: (id, language, patch) => set((state) => ({ dialogueLines: editLine(state.dialogueLines, id, language, patch) })),
  setLineSpeaker: (id, speaker) => set((state) => ({
    dialogueLines: state.dialogueLines.map((l) => (l.id === id ? { ...l, speaker: speaker === 1 ? 1 : 0 } : l)),
  })),
  setLineFace: (id, face) => set((state) => ({
    // Without the key, not empty: that is a line that says nothing of the face.
    dialogueLines: state.dialogueLines.map(({ face: was, ...l }) => (l.id === id ? { ...l, ...(face ? { face } : {}) } : { ...l, ...(was ? { face: was } : {}) })),
  })),
  showLine: (id) => set({ lineOnStage: id }),
  moveLine: (id, by) => set((state) => ({ dialogueLines: moveLine(state.dialogueLines, id, by) })),
  removeLine: (id) => set((state) => ({ dialogueLines: state.dialogueLines.filter((l) => l.id !== id) })),
  setDialogueLines: (lines) => set((state) => ({
    dialogueLines: typeof lines === 'function' ? lines(state.dialogueLines) : lines,
  })),
  /** Back to one narrator: the second character and the lines go. */
  clearDialogue: () => set((state) => ({ second: null, dialogueLines: [], voices: [state.voices?.[0] || {}, {}] })),
});

// ── Where the scene happens and what is on its stage (utils/stageSet.js) ───
const createStageSlice = (set) => ({
  place: '',
  props: [],
  shot: '',
  setShot: (shot) => set({ shot }),
  setPlace: (place) => set({ place }),
  addProp: (id) => set((state) => ({ props: addProp(state.props, id) })),
  moveProp: (index, to) => set((state) => ({ props: state.props.map((p, i) => (i === index ? cleanProp({ ...p, ...to }) : p)) })),
  removeProp: (index) => set((state) => ({ props: state.props.filter((_, i) => i !== index) })),
});

const createStorySlice = (set, get) => ({
  sceneTitle: '',
  storyTitle: '',
  storyDescription: '',
  storyScenes: [],
  sceneTitlesById: {},
  currentSceneId: '',
  currentStoryId: '',
  // Whether the current story is reachable via its public share link — set
  // from the server (loaded story / after a publish call), never assumed.
  isStoryPublic: false,
  timelineBlocks: [],
  timelineDuration: 10,

  setSceneTitle: (title) => set({ sceneTitle: title }),
  setStoryTitle: (title) => set({ storyTitle: title }),
  setStoryDescription: (desc) => set({ storyDescription: desc }),

  addTimelineBlock: (block) => set((state) => {
    const newBlock = {
      id: newId(),
      type: block.type || 'action',
      startSec: block.startSec ?? 0,
      endSec: block.endSec ?? 2,
      ref: block.ref || '',
      ...block,
    };
    return { timelineBlocks: [...state.timelineBlocks, newBlock] };
  }),
  updateTimelineBlock: (id, updates) => set((state) => ({
    timelineBlocks: state.timelineBlocks.map((b) => (b.id === id ? { ...b, ...updates } : b)),
  })),
  removeTimelineBlock: (id) => set((state) => ({
    timelineBlocks: state.timelineBlocks.filter((b) => b.id !== id),
  })),
  setTimelineDuration: (duration) => set({ timelineDuration: Math.max(1, duration) }),

  setStoryScenes: (scenesConfig) => set((state) => ({
    storyScenes: typeof scenesConfig === 'function' ? scenesConfig(state.storyScenes) : scenesConfig,
  })),
  addStoryScene: (sceneId, transitionText = '', durationSeconds = 8) => set((state) => ({
    storyScenes: [...state.storyScenes, { sceneId, transitionText, durationSeconds, markerUrl: '' }],
  })),
  /**
   * Puts a scene entry at a position rather than at the end — what duplicating
   * needs, since a copy belongs beside its original and not after everything.
   * Carries the whole entry, so the copy keeps the pacing and the marker the
   * original had.
   */
  insertStoryScene: (index, entry) => set((state) => {
    const next = [...state.storyScenes];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, {
      transitionText: '', durationSeconds: 8, markerUrl: '', ...entry,
    });
    return { storyScenes: next };
  }),
  removeStoryScene: (index) => set((state) => ({
    storyScenes: state.storyScenes.filter((_, i) => i !== index),
  })),
  updateStoryScene: (index, key, value) => set((state) => ({
    storyScenes: state.storyScenes.map((item, i) => {
      if (i !== index) return item;
      if (key === 'durationSeconds') return { ...item, durationSeconds: Math.max(0, Number(value) || 0) };
      return { ...item, [key]: value };
    }),
  })),
  reorderStoryScenes: (from, to) => set((state) => {
    const prev = state.storyScenes;
    if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) return { storyScenes: prev };
    const next = [...prev];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return { storyScenes: next };
  }),
  setSceneTitlesById: (titles) => set((state) => ({
    sceneTitlesById: typeof titles === 'function' ? titles(state.sceneTitlesById) : { ...state.sceneTitlesById, ...titles },
  })),
  setCurrentSceneId: (id) => set({ currentSceneId: id }),
  setCurrentStoryId: (id) => set({ currentStoryId: id }),
  setIsStoryPublic: (v) => set({ isStoryPublic: Boolean(v) }),
  // The story as the server last had it, { storyId, version, signature }
  // (utils/storyDraft.js): what is on screen and differs was never sent.
  storySaved: null,
  setStorySaved: (storySaved) => set({ storySaved }),

  // Clears the avatar/speech/scene fields left over from whatever was being
  // edited before, so "new scene" / "new story" entry points start from a
  // blank scene instead of inheriting the previous one (avatar, narration
  // text and audio, transform, etc). Story-level fields (title, description,
  // scene list) are intentionally left alone — callers reset those too when
  // starting a brand-new story.
  // `keepCharacter` carries the avatar and how it is staged (pose, placement,
  // animation settings) into the next scene, clearing only what is specific to
  // the scene being left behind. Chaining scenes in one story almost always
  // means the same narrator, so re-picking the avatar every time is busywork —
  // whereas starting a standalone scene should begin from nothing.
  resetSceneForNew: ({ keepCharacter = false } = {}) => set({
    ...(keepCharacter ? {} : {
      avatarUrl: '',
      transform: { positionX: 0, positionY: 0, positionZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1 },
      posePreset: 'idle',
      animSpeed: 1,
      animLoopOnce: false,
      face: '',
      textDisplayMode: 'bubble',
      second: null,
      voices: [{}, {}],
      // The next scene of a story is most often in the same place.
      ...stageFromContent(null),
    }),
    // Always cleared — these describe the scene that was just finished.
    dialogueLines: [],
    speechText: '',
    narrativeAudioUrl: '',
    narrativeSentenceTimeline: [],
    narrations: {},
    editingLanguage: get().narrationLanguage,
    sceneTitle: '',
    currentSceneId: '',
    timelineBlocks: [],
    timelineDuration: 10,
  }),

  buildScenePayload: (existingId) => {
    const { sceneTitle, avatarUrl, posePreset, transform, timelineBlocks, timelineDuration, animSpeed, animLoopOnce, face, vrmaUrl } = get();
    // Only when there is one: a scene of one narrator saves exactly as before.
    const { avatar2, dialogue, firstVoices } = dialogueForSave({
      second: get().second, lines: get().dialogueLines, voices: get().voices,
    });
    return {
      sceneId: existingId !== undefined ? existingId : (get().currentSceneId || undefined),
      metadata: { title: sceneTitle || 'Untitled Scene', theme: '' },
      content: {
        avatar: {
          modelUrl: avatarUrl,
          posePreset,
          // How the pose actually plays. Without these a scene reopened (or
          // opened by a viewer) silently fell back to the defaults, no matter
          // what was set when it was authored.
          animSpeed,
          animLoopOnce,
          ...(face ? { face } : {}),
          // Blob URLs die with the page, so only a real uploaded URL is worth
          // persisting — see handleLoadVrma in EditorPage.
          vrmaUrl: sanitizeUrl(vrmaUrl),
          ...(Object.keys(firstVoices).length ? { voices: firstVoices } : {}),
          transform: {
            position: [transform.positionX, transform.positionY, transform.positionZ],
            rotation: [
              ((transform.rotationX ?? 0) * Math.PI) / 180,
              ((transform.rotationY ?? 0) * Math.PI) / 180,
              ((transform.rotationZ ?? 0) * Math.PI) / 180,
            ],
            scale: [transform.scale, transform.scale, transform.scale],
          },
        },
        narrative: buildNarrative(get()),
        ...(avatar2 ? { avatar2 } : {}),
        ...(dialogue.length ? { dialogue } : {}),
        ...stageForSave(get()),
        timeline: {
          duration: timelineDuration,
          blocks: timelineBlocks,
        },
      },
    };
  },
});

export const useSceneStore = create(
  persist(
    (...args) => ({
      ...createAvatarSlice(...args),
      ...createSpeechSlice(...args),
      ...createStorySlice(...args),
      ...createDialogueSlice(...args),
      ...createStageSlice(...args),
    }),
    {
      name: STORE_KEY,
      partialize: (state) => ({
        // avatarUrl is intentionally excluded — scene data is always loaded from
        // the API via sceneId, and persisting it caused stale-state races on F5.
        posePreset: state.posePreset,
        face: state.face,
        transform: state.transform,
        speechText: state.speechText,
        narrativeAudioUrl: sanitizeUrl(state.narrativeAudioUrl),
        narrations: state.narrations,
        narrationLanguage: state.narrationLanguage,
        editingLanguage: state.editingLanguage,
        textDisplayMode: state.textDisplayMode,
        sceneTitle: state.sceneTitle,
        currentSceneId: state.currentSceneId,
        storyTitle: state.storyTitle,
        storyDescription: state.storyDescription,
        currentStoryId: state.currentStoryId,
        isStoryPublic: state.isStoryPublic,
        storyScenes: state.storyScenes,
        storySaved: state.storySaved,
        sceneTitlesById: state.sceneTitlesById,
        timelineBlocks: state.timelineBlocks,
        timelineDuration: state.timelineDuration,
        second: state.second?.modelUrl?.startsWith('blob:') ? null : state.second,
        dialogueLines: state.dialogueLines,
        voices: state.voices,
        place: state.place,
        props: state.props,
        shot: state.shot,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;

        // Discard any blob URL that somehow got persisted
        if (state.avatarUrl?.startsWith('blob:')) {
          state.avatarUrl = '';
          _hadLocalAvatarOnInit = true;
        }

        // Migrate from old localStorage key (one-time)
        try {
          const legacy = localStorage.getItem(LEGACY_AVATAR_KEY) || '';
          if (legacy && !legacy.startsWith('blob:') && !state.avatarUrl) {
            state.avatarUrl = legacy;
          }
          localStorage.removeItem(LEGACY_AVATAR_KEY);
        } catch { /* ignore */ }
      },
    }
  )
);
