import * as THREE from 'three';
import { pickMouthSource } from '../../utils/lipsyncSources';
import { createNarrationMouth } from '../../utils/narrationMouth';
import { SHUT } from '../../utils/speechMouth';
import { isPseudoJawRig } from './jawBones';

export const DEFAULT_LIP_SYNC_CONFIG = {
  amplitudeMultiplier: 18,
  // Global ceiling on how wide the mouth opens (0–1). 1.0 = full ARKit gape
  // (looked exaggerated on TTS); ~0.7 keeps speech natural without going slack.
  mouthOpenScale: 0.7,
  noiseGate: 0.008,
  adaptiveNoiseGate: true,
  noiseFloorMultiplier: 2.2,
  noiseFloorRiseSpeed: 1.8,
  noiseFloorFallSpeed: 0.8,
  fullBandMix: 0.35,
  speechBandMix: 0.65,
  enableBandEnergy: true,
  visemeMode: 'heuristic',
  timelineMouthWeight: 0.72,
  timelineSpeechWeight: 0.28,
  enableJawFallback: true,
  jawFallbackStrength: 0.7,
  jawAttackSpeed: 22,
  jawReleaseSpeed: 12,
  jawMaxDeltaPerSecond: 4,
  enableJawMicroJitter: true,
  jawMicroJitterAmount: 0.045,
  jawMicroJitterSpeed: 7.5,
  showBlendshapeDebug: false,
};

const NO_RIG_SAFE_PRESET = {
  amplitudeMultiplier: 10,
  noiseGate: 0.03,
  jawFallbackStrength: 0.14,
  jawAttackSpeed: 18,
  jawReleaseSpeed: 10,
  jawMaxDeltaPerSecond: 2.6,
  jawMicroJitterAmount: 0.02,
};

function averageRange(freqData, hzPerBin, minHz, maxHz) {
  if (!freqData?.length || !hzPerBin) return 0;
  const minBin = Math.max(0, Math.floor(minHz / hzPerBin));
  const maxBin = Math.min(freqData.length - 1, Math.ceil(maxHz / hzPerBin));
  if (maxBin < minBin) return 0;

  let sum = 0;
  for (let i = minBin; i <= maxBin; i++) {
    sum += freqData[i] / 255;
  }
  return sum / Math.max(1, maxBin - minBin + 1);
}

/**
 * The first character's mouth, each frame: sound by sound when what is said is
 * known (utils/mouthShapes.js), otherwise by the volume of the voice.
 */
export class NarratorMouth {
  constructor() {
    this.open = 0;
    this.noiseFloor = 0.005;
    this.jitter = 0;
    // Reused between frames, allocated once per fftSize.
    this.wave = null;
    this.bands = null;
    // Whether the analyser has reported any sound for the current audio. On
    // iPhone it never does, and the mouth then follows the decoded file instead.
    this.heard = { url: '', heard: false };
    this.fromFile = null;
    // What the last frame did, for the panels that show it.
    this.seen = { mouthOpen: 0, rms: 0, speechBand: 0, mode: 'idle', analyserReady: false, mouthTargetCount: 0, jawBoneCount: 0 };
  }

  frame({ delta, actor, lipSync, jawBones, hasArkitVisemes, analyser, config, secondSpeaks, spoken, audioUrl, speaking, time }) {
    const hasMorphs = lipSync?.hasTargets;
    const pseudoJawRig = isPseudoJawRig(jawBones);
    const effectiveConfig = pseudoJawRig
      ? {
          ...config,
          ...NO_RIG_SAFE_PRESET,
        }
      : config;
    // The first character's mouth stays shut while the second one speaks:
    // the analyser hears the voice whoever's line it is.
    const mouthSource = secondSpeaks ? "none" : pickMouthSource({
      hasAnalyser: Boolean(analyser),
      hasMorphs,
      hasJaw: jawBones.length > 0,
    });
    // Sound by sound (utils/mouthShapes.js), on any face but one whose jaw
    // the author chose or turned off by hand: those stay with the volume.
    const ownMouth = lipSync?.hasMouth && (lipSync._mouthTargetCount > 0
      || (effectiveConfig.enableJawFallback && jawBones.every((b) => b === lipSync._jawBone)));
    const saying = !secondSpeaks && spoken && effectiveConfig.visemeMode === "timeline" ? spoken : null;

    // Once the voice stops the lips still have to come together, before the
    // branches below, which know nothing of these shapes, take over again.
    const bySound = Boolean(ownMouth && (saying || actor?.mouthOpenBySound));
    // The branches below write over the whole face, and in silence they clear
    // it: the feeling is taken off before them and put back after.
    if (!bySound) actor?.mood.lift();
    if (bySound) {
      actor.say(saying || SHUT, delta);
      this.seen = {
        mouthOpen: saying?.level ?? 0,
        rms: 0,
        speechBand: 0,
        mode: "sounds",
        analyserReady: Boolean(analyser),
        hasMorphs,
        hasArkitVisemes,
        mouthTargetCount: lipSync._mouthTargetCount,
        jawBoneCount: jawBones.length,
      };
    } else if (mouthSource === "analyser") {
      const binCount = analyser.frequencyBinCount;
      if (
        !this.wave ||
        this.wave.length !== binCount
      ) {
        this.wave = new Uint8Array(binCount);
      }
      if (
        !this.bands ||
        this.bands.length !== binCount
      ) {
        this.bands = new Uint8Array(binCount);
      }
      analyser.getByteTimeDomainData(this.wave);
      analyser.getByteFrequencyData(this.bands);

      let sum = 0;
      for (let i = 0; i < binCount; i++) {
        const v = (this.wave[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / binCount);

      const sampleRate = analyser.context.sampleRate || 48000;
      const hzPerBin = sampleRate / analyser.fftSize;
      const speechBand = averageRange(
        this.bands,
        hzPerBin,
        300,
        3000,
      );
      const lowBand = averageRange(
        this.bands,
        hzPerBin,
        200,
        700,
      );
      const midBand = averageRange(
        this.bands,
        hzPerBin,
        700,
        2400,
      );
      const highBand = averageRange(
        this.bands,
        hzPerBin,
        2400,
        5000,
      );

      const fullBandSource = rms;
      const speechBandSource = speechBand;
      const weightedEnergy = effectiveConfig.enableBandEnergy
        ? fullBandSource * effectiveConfig.fullBandMix +
          speechBandSource * effectiveConfig.speechBandMix
        : fullBandSource;

      const isLoudFrame = weightedEnergy > this.noiseFloor;
      const floorTrackingSpeed = isLoudFrame
        ? effectiveConfig.noiseFloorRiseSpeed
        : effectiveConfig.noiseFloorFallSpeed;
      this.noiseFloor = THREE.MathUtils.lerp(
        this.noiseFloor,
        weightedEnergy,
        THREE.MathUtils.clamp(floorTrackingSpeed * delta, 0, 1),
      );

      const adaptiveGate = effectiveConfig.adaptiveNoiseGate
        ? Math.max(
            effectiveConfig.noiseGate,
            this.noiseFloor *
              effectiveConfig.noiseFloorMultiplier,
          )
        : effectiveConfig.noiseGate;

      const amplified = weightedEnergy * effectiveConfig.amplitudeMultiplier;
      const gated =
        amplified <= adaptiveGate
          ? 0
          : (amplified - adaptiveGate) / Math.max(0.0001, 1 - adaptiveGate);
      const mouthTarget = THREE.MathUtils.clamp(gated, 0, 1);

      const prevOpen = this.open;
      const smoothingSpeed =
        mouthTarget > prevOpen
          ? effectiveConfig.jawAttackSpeed
          : effectiveConfig.jawReleaseSpeed;
      const smoothedOpen = THREE.MathUtils.lerp(
        prevOpen,
        mouthTarget,
        THREE.MathUtils.clamp(smoothingSpeed * delta, 0, 1),
      );
      const maxDelta = effectiveConfig.jawMaxDeltaPerSecond * delta;
      this.open = THREE.MathUtils.clamp(
        smoothedOpen,
        prevOpen - maxDelta,
        prevOpen + maxDelta,
      );
      let mouthOpen = THREE.MathUtils.clamp(
        this.open,
        0,
        1,
      );

      // iPhone (WebKit) can feed this analyser pure silence while the audio
      // plays, so the mouth never moved there. Until the analyser has heard
      // anything for this audio, follow the decoded file's loudness instead.
      const narrationUrl = audioUrl;
      if (this.heard.url !== narrationUrl) {
        this.heard = { url: narrationUrl, heard: false };
      }
      if (rms > 0.01) this.heard.heard = true;
      if (narrationUrl && !this.heard.heard) {
        if (!this.fromFile) this.fromFile = createNarrationMouth();
        mouthOpen = this.fromFile.level({
          src: narrationUrl,
          currentSrc: narrationUrl,
          paused: !speaking,
          ended: false,
          currentTime: time,
        }, null);
      }

      if (hasMorphs) {
        const sumBands = Math.max(0.0001, lowBand + midBand + highBand);
        const vowelOpen = THREE.MathUtils.clamp(
          (lowBand + midBand) / sumBands,
          0,
          1,
        );
        const bright = THREE.MathUtils.clamp(highBand / sumBands, 0, 1);
        const mouthScale = effectiveConfig.mouthOpenScale ?? 1;
        const openScaled = mouthOpen * mouthScale;

        lipSync.setGroupValue("aa", openScaled * vowelOpen);
        lipSync.setGroupValue(
          "oh",
          openScaled * THREE.MathUtils.clamp(lowBand / sumBands, 0, 1),
        );
        lipSync.setGroupValue("ee", openScaled * bright);
        lipSync.setGroupValue("fv", openScaled * bright * 0.65);
        lipSync.setGroupValue("mbp", (1 - mouthOpen) * 0.2);
      }

      // Visible baseline so the jaw always opens noticeably when audio is
      // playing, regardless of blendshape mapping — scaled by mouthOpenScale.
      if (hasMorphs) {
        lipSync.setGroupValue(
          "mouthOpen",
          mouthOpen * 0.45 * (effectiveConfig.mouthOpenScale ?? 1),
        );
      }

      if (
        effectiveConfig.enableJawFallback &&
        !hasMorphs &&
        jawBones.length > 0
      ) {
        this.jitter +=
          delta * effectiveConfig.jawMicroJitterSpeed * Math.PI * 2;
        const jawJitter = effectiveConfig.enableJawMicroJitter
          ? Math.sin(this.jitter) *
            effectiveConfig.jawMicroJitterAmount *
            mouthOpen
          : 0;
        const jawOpen = THREE.MathUtils.clamp(
          (mouthOpen + jawJitter) * (effectiveConfig.mouthOpenScale ?? 1),
          0,
          1,
        );
        const jawAngleDeg = pseudoJawRig ? 6.5 : 18;
        const jawOpenAngle = THREE.MathUtils.degToRad(
          jawAngleDeg * effectiveConfig.jawFallbackStrength * jawOpen,
        );
        jawBones.forEach((bone, index) => {
          if (!bone?.userData?.__jawRestQuat) return;
          bone.quaternion.copy(bone.userData.__jawRestQuat);
          const factor = pseudoJawRig ? (index === 0 ? 1 : -0.45) : 1;
          bone.rotateX(jawOpenAngle * factor);
        });
      }

      this.seen = {
        mouthOpen,
        rms,
        speechBand,
        mode: `${effectiveConfig.visemeMode}${
          !hasMorphs && jawBones.length > 0
            ? pseudoJawRig
              ? " (pseudo-safe)"
              : " (jaw)"
            : ""
        }`,
        analyserReady: true,
        hasMorphs,
        hasArkitVisemes,
        mouthTargetCount: lipSync?._mouthTargetCount ?? 0,
        jawBoneCount: jawBones.length,
      };
    } else {
      // No active audio — reset mouth morphs
      this.open = THREE.MathUtils.lerp(
        this.open,
        0,
        THREE.MathUtils.clamp(effectiveConfig.jawReleaseSpeed * delta, 0, 1),
      );

      lipSync?.resetAll();

      jawBones.forEach((bone) => {
        if (bone?.userData?.__jawRestQuat) {
          bone.quaternion.copy(bone.userData.__jawRestQuat);
        }
      });

      const hasAnalyser = Boolean(analyser);
      const hasRigTargets = hasMorphs || jawBones.length > 0;
      this.seen = {
        mouthOpen: 0,
        rms: 0,
        speechBand: 0,
        mode: !hasAnalyser
          ? "no-analyser"
          : !hasRigTargets
            ? "no-rig"
            : "idle",
        analyserReady: hasAnalyser,
        hasMorphs,
        hasArkitVisemes,
        mouthTargetCount: lipSync?._mouthTargetCount ?? 0,
        jawBoneCount: jawBones.length,
      };
    }

    if (!bySound) actor?.mood.lay();
  }
}
