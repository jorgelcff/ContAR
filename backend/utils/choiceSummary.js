const { optionAt } = require('./storyGraph');
const { INTERACTION_EVENTS } = require('../models/Session');

/**
 * What a mediator is told about a child's answers, per story
 * (docs/historias-interativas.md, section 7): the way of the last session,
 * how many sessions chose each option, and whether the character was tapped.
 * Told as what happened: no score, no right answer, no response time, nothing
 * to compare with another child. "No answer, went on by itself" is counted
 * apart, never as the child's choice.
 */

const MAX_PATH = 200;

/** An option as it was in that session's version of the story, or a note that it is gone. */
function asItWas(story, optionId, version) {
  const found = story ? optionAt(story, optionId, version) : null;
  // No record of what it was, as for a session from before this existed.
  if (!found) return { optionId, label: null, pictogram: '', note: 'missing' };
  const { option, changed, removed } = found;
  return {
    optionId,
    label: option.label || {},
    pictogram: option.pictogram?.url || '',
    note: removed ? 'removed' : changed ? 'changed' : null,
  };
}

function pathOf(session, story) {
  const path = [];
  for (const e of session.events) {
    if (e.type === 'scene_started') {
      if (path.length >= MAX_PATH) break;
      path.push({ scene: e.scene, node: e.node || '', asked: null, answer: null });
      continue;
    }
    const step = path[path.length - 1];
    if (!step) continue;
    if (e.type === 'interaction_shown') step.asked = e.kind;
    else if (e.type === 'option_chosen' || e.type === 'default_used') {
      step.answer = { ...asItWas(story, e.optionId, session.storyVersion), auto: e.type === 'default_used' };
    } else if (e.type === 'character_tapped') step.answer = { tapped: true };
  }
  return path;
}

/**
 * @param sessions  newest first
 * @param stories   Map of storyId to the story with scenes, retiredOptions
 * @param titleOf   storyId → title
 */
function choicesOf(sessions, stories, titleOf) {
  const byStory = new Map();
  for (const session of sessions) {
    if (!session.events.some((e) => INTERACTION_EVENTS.includes(e.type))) continue;
    if (!byStory.has(session.storyId)) byStory.set(session.storyId, []);
    byStory.get(session.storyId).push(session);
  }
  return [...byStory].map(([storyId, list]) => {
    const story = stories.get(storyId);
    const questions = new Map();
    for (const session of list) {
      // Counted once per session: a question asked again after a loop is the same sitting.
      const seen = { shown: new Set(), chose: new Set(), auto: new Set(), tapped: new Set() };
      for (const e of session.events) {
        if (!e.node) continue;
        if (e.type === 'interaction_shown' && !questions.has(e.node)) {
          questions.set(e.node, { node: e.node, kind: e.kind, scene: e.scene, shownIn: 0, options: new Map(), noAnswerIn: 0, tappedIn: 0 });
        }
        const q = questions.get(e.node);
        if (!q) continue;
        if (e.type === 'interaction_shown' && !seen.shown.has(e.node)) { seen.shown.add(e.node); q.shownIn += 1; }
        if (e.type === 'option_chosen' && !seen.chose.has(`${e.node} ${e.optionId}`)) {
          seen.chose.add(`${e.node} ${e.optionId}`);
          if (!q.options.has(e.optionId)) q.options.set(e.optionId, { ...asItWas(story, e.optionId, session.storyVersion), chosenIn: 0 });
          q.options.get(e.optionId).chosenIn += 1;
        }
        if (e.type === 'default_used' && !seen.auto.has(e.node)) { seen.auto.add(e.node); q.noAnswerIn += 1; }
        if (e.type === 'character_tapped' && !seen.tapped.has(e.node)) { seen.tapped.add(e.node); q.tappedIn += 1; }
      }
    }
    return {
      storyId,
      storyTitle: titleOf(storyId),
      sessions: list.length,
      last: { sessionId: list[0]._id, startedAt: list[0].startedAt, path: pathOf(list[0], story) },
      questions: [...questions.values()].map((q) => ({ ...q, options: [...q.options.values()] })),
    };
  });
}

module.exports = { choicesOf, asItWas };
