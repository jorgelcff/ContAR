import { ANIMATED_PRESETS } from './posePresets';
import { isSpeakerPreset } from './speakerStyles';
import { beatOf } from './staticPoses';

/**
 * The poses as an author chooses them: by what they say, not by how they are
 * made. They were split into "animated" and "static", which told nobody where
 * to look for a greeting, and all of them move now.
 */
export const POSE_GROUPS = [
  { label: 'poseGroupTalk', poses: [
    ['idle', 'poseIdle'], ['neutral', 'poseNeutral'], ['wave', 'poseWave'], ['listen', 'poseListen'], ['agree', 'poseAgree'],
    ['disagree', 'poseDisagree'], ['think', 'poseThink'], ['shrug', 'poseShrug'], ['point', 'posePoint'],
    ['present', 'posePresent'], ['thumbs_up', 'poseThumbsUp'], ['clap', 'poseClap'],
    ['arms_crossed', 'poseArmsCrossed'], ['hands_on_hips', 'poseHandsOnHips'],
  ] },
  { label: 'poseGroupFeel', poses: [
    ['happy', 'poseHappy'], ['celebrate', 'poseCelebrate'], ['sad', 'poseSad'], ['surprised', 'poseSurprised'],
    ['angry', 'poseAngry'], ['worried', 'poseWorried'],
  ] },
  { label: 'poseGroupTell', poses: [
    ['speaker', 'poseSpeaker'], ['speaker_calm', 'poseSpeakerCalm'], ['speaker_wide', 'poseSpeakerWide'],
    ['speaker_excited', 'poseSpeakerExcited'], ['speaker_left', 'poseSpeakerLeft'], ['speaker_right', 'poseSpeakerRight'],
  ] },
  { label: 'poseGroupMove', moves: true, poses: [
    ['walk', 'poseWalk'], ['walk_circle', 'poseWalkCircle'], ['slow_run', 'poseSlowRun'], ['run', 'poseRun'],
    ['sneak', 'poseSneak'], ['dance', 'poseDance'], ['dance_samba', 'poseDanceSamba'],
  ] },
  { label: 'poseGroupRite', poses: [
    ['bow', 'poseBow'], ['salute', 'poseSalute'], ['pray', 'posePray'], ['t_pose', 'poseTPose'],
  ] },
];

/** For the second character of a dialogue, who stands and talks. */
export const TALKING_GROUPS = POSE_GROUPS.filter((g) => !g.moves)
  .map((g) => ({ ...g, poses: g.poses.filter(([id]) => id !== 't_pose') }));

/** Whether how fast and how many times mean anything for a pose. */
export function hasPace(preset) {
  const name = String(preset || 'idle').toLowerCase();
  return name.startsWith('clip:') || ANIMATED_PRESETS.includes(name) || isSpeakerPreset(name) || Boolean(beatOf(name));
}
