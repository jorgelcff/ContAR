const mongoose = require('mongoose');

// No _id per entry — these are read back as a plain array and diffed/compared
// wholesale, never addressed by their own id.
const SentenceTimelineEntrySchema = new mongoose.Schema(
  {
    start: { type: Number, required: true },
    end:   { type: Number, required: true },
    text:  { type: String, default: '' },
  },
  { _id: false },
);

const SceneSchema = new mongoose.Schema({
  sceneId:  { type: String, required: true, unique: true },
  ownerId:  { type: String, default: '' },
  metadata: {
    title: { type: String, default: 'Untitled Scene' },
    theme: { type: String, default: '' },
  },
  content: {
    avatar: {
      modelUrl:   { type: String, default: '' },
      posePreset: { type: String, default: 'idle' },
      // How the pose plays back: speed multiplier, whether it runs once instead
      // of looping, an optional VRM expression, and a custom .vrma animation.
      animSpeed:     { type: Number,  default: 1 },
      animLoopOnce:  { type: Boolean, default: false },
      // The feeling on the face (utils/face.js). Absent: the pose's own.
      face:          { type: String,  default: undefined },
      // What VRM scenes had before `face`; read by faceOf in the frontend.
      vrmExpression: { type: String,  default: '' },
      vrmaUrl:       { type: String,  default: '' },
      // Which voice says this character's lines in a dialogue, per language
      // ({ pt: 'pt-BR-…' }). Absent on every scene before dialogue existed.
      voices:        { type: mongoose.Schema.Types.Mixed, default: undefined },
      transform: {
        position: { type: [Number], default: [0, 0, 0] },
        rotation: { type: [Number], default: [0, 0, 0] },
        scale:    { type: [Number], default: [1, 1, 1] },
      },
    },
    narrative: {
      text:     { type: String, default: '' },
      audioUrl: { type: String, default: '' },
      // When each sound of that recording is said, for the mouth
      // (utils/mouthTrack.js). Empty for one recorded before this existed.
      mouth:    { type: String, default: '' },
      // Which language `text` and `audioUrl` above are in. Empty on every
      // scene saved before this existed, which the viewer reads as "the
      // original, whatever it is" — it will not claim a fallback happened.
      language: { type: String, default: '' },
      // The same narration in other languages: { en: { text, audioUrl }, … }.
      // A QR code left at a poster is read by whoever walks past it, and there
      // is nobody standing there to explain which language it is in.
      // Deliberately a separate audio file per language rather than one shared
      // recording — see utils/narration.js on why a language is never applied
      // by halves.
      translations: { type: mongoose.Schema.Types.Mixed, default: {} },
      // Per-sentence timing from Azure's synthesis (real audio seconds, not a
      // word-count estimate), so the narrator's gestures can sync to the
      // actual speech instead of guessing its pace. Empty for scenes recorded
      // before this existed, or narrated via the Web Speech API fallback —
      // the pacing estimate in narrationGestures.js covers those.
      sentenceTimeline: {
        type: [SentenceTimelineEntrySchema],
        default: [],
      },
      // How narration text is shown: 'bubble' | 'subtitle' | 'none'.
      displayMode: { type: String, default: 'bubble' },
      bubbleStyle: {
        color:    { type: String, default: '#ffffff' },
        fontSize: { type: Number, default: 14 },
      },
    },
    // A second character and lines in turns (docs/historias-interativas.md,
    // section 5), checked in utils/dialogue.js. Both absent on a scene of one
    // narrator, which then plays exactly as before.
    avatar2:  { type: mongoose.Schema.Types.Mixed, default: undefined },
    dialogue: { type: mongoose.Schema.Types.Mixed, default: undefined },
    // Where it happens and what is on its stage (utils/stageSet.js). Absent on
    // a scene with neither.
    place: { type: String, default: undefined },
    props: { type: mongoose.Schema.Types.Mixed, default: undefined },
    // How close the characters are seen; absent for whole bodies.
    shot: { type: String, default: undefined },
    timeline: {
      duration: { type: Number, default: 10 },
      blocks:   { type: mongoose.Schema.Types.Mixed, default: [] },
    },
  },
  // The narrator photographed on stage, shown on the scene and story lists: a
  // small data URL, and when it was taken (which is what busts the cache).
  // Never part of the scene the viewer downloads.
  thumbnail:   { type: String, default: '', select: false },
  thumbnailAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Scene', SceneSchema);
