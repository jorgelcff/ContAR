import { RULES } from './interactionRules';

/**
 * The story as a graph, for the player and the editor
 * (docs/historias-interativas.md). Scenes are nodes; an interaction says where
 * each answer leads; an entry without one leads to the next scene in order,
 * which is all a linear story ever does. The server validates the same way
 * (backend/utils/storyGraph.js), and refuses to publish what fails here.
 */
export const END = 'end';
export const ASKS = ['tap', 'choice', 'yesno'];

/** Ordered, each with a node id: a story saved before ids existed gets stand-ins. */
export function toNodes(scenes) {
  const seen = new Set();
  return [...(scenes || [])]
    .sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
    .map((scene, i) => {
      let nodeId = scene?.nodeId || `n${i}`;
      if (seen.has(nodeId)) nodeId = `n${i}`;
      seen.add(nodeId);
      return { ...scene, nodeId };
    });
}

export const asks = (node) => ASKS.includes(node?.interaction?.kind);
const options = (node) => (node?.interaction?.kind === 'choice' || node?.interaction?.kind === 'yesno' ? node.interaction.options || [] : []);

/** Where a node can go, as positions or END. A link to a scene that is gone ends the story. */
export function exitsOf(nodes, index) {
  const node = nodes[index];
  if (!node) return [END];
  const position = new Map(nodes.map((n, i) => [n.nodeId, i]));
  const resolve = (next) => {
    if (next === END) return END;
    if (!next) return index + 1 < nodes.length ? index + 1 : END;
    return position.has(next) ? position.get(next) : END;
  };
  const choices = options(node);
  return choices.length ? choices.map((o) => resolve(o.next)) : [resolve(node.interaction?.next)];
}

/** Where the story goes from this node, with this answer (none for a tap or no question). */
export function nextOf(nodes, index, optionId) {
  const choices = options(nodes[index]);
  if (!choices.length) return exitsOf(nodes, index)[0];
  const at = choices.findIndex((o) => o.optionId === optionId);
  return at < 0 ? END : exitsOf(nodes, index)[at];
}

/**
 * Scenes on the longest way from this node to an end, itself included; null
 * when a loop can be reached from here, for then there is no longest way.
 */
export function longestToEnd(nodes, index) {
  const memo = new Map();
  const onPath = new Set();
  const walk = (i) => {
    if (memo.has(i)) return memo.get(i);
    if (onPath.has(i)) return null;
    onPath.add(i);
    let best = 0;
    for (const t of exitsOf(nodes, i)) {
      if (t === END) continue;
      const rest = walk(t);
      if (rest === null) { onPath.delete(i); memo.set(i, null); return null; }
      best = Math.max(best, rest);
    }
    onPath.delete(i);
    memo.set(i, best + 1);
    return best + 1;
  };
  return nodes[index] ? walk(index) : 0;
}

/**
 * What keeps the story from being published, as [{ nodeId, code }] — the same
 * codes the server answers with.
 */
export function validate(nodes) {
  const problems = [];
  const ids = new Set(nodes.map((n) => n.nodeId));
  const graph = nodes.map((node, i) => {
    const choices = options(node);
    const kind = node.interaction?.kind;
    if (kind === 'choice' || kind === 'yesno') {
      const [min, max] = kind === 'yesno' ? [2, 2] : [RULES.minOptions, RULES.maxOptions];
      if (choices.length < min || choices.length > max) problems.push({ nodeId: node.nodeId, code: 'options_count' });
      if (choices.some((o) => !Object.values(o.label || {}).some((w) => w?.text?.trim()))) problems.push({ nodeId: node.nodeId, code: 'option_label' });
      if (choices.some((o) => !o.pictogram?.url)) problems.push({ nodeId: node.nodeId, code: 'option_pictogram' });
    }
    const named = choices.length ? choices.map((o) => o.next) : [node.interaction?.next];
    if (named.some((t) => t && t !== END && !ids.has(t))) problems.push({ nodeId: node.nodeId, code: 'unknown_target' });
    return exitsOf(nodes, i);
  });
  if (!nodes.length) return problems;
  const reached = new Set([0]);
  const queue = [0];
  while (queue.length) {
    for (const t of graph[queue.shift()]) if (t !== END && !reached.has(t)) { reached.add(t); queue.push(t); }
  }
  const ends = new Set();
  for (let grew = true; grew;) {
    grew = false;
    graph.forEach((out, i) => {
      if (!ends.has(i) && out.some((t) => t === END || ends.has(t))) { ends.add(i); grew = true; }
    });
  }
  nodes.forEach((node, i) => {
    if (!reached.has(i)) problems.push({ nodeId: node.nodeId, code: 'unreachable' });
    else if (!ends.has(i)) problems.push({ nodeId: node.nodeId, code: 'no_end' });
  });
  return problems;
}

/** Steps from the first scene, for the map: unreachable scenes come last, at -1. */
export function levels(nodes) {
  const depth = nodes.map(() => -1);
  if (!nodes.length) return depth;
  depth[0] = 0;
  const queue = [0];
  while (queue.length) {
    const i = queue.shift();
    for (const t of exitsOf(nodes, i)) if (t !== END && depth[t] < 0) { depth[t] = depth[i] + 1; queue.push(t); }
  }
  return depth;
}

/**
 * Where one answer runs into another's. A scene with no link of its own goes on
 * to the next in the list, which after a question is usually what a different
 * answer leads to: a child who chose the first card watched all three. Lists
 * [{ at, into }] of positions; a link the author made is never listed.
 */
export function spillsOf(nodes, index) {
  const targets = new Set(exitsOf(nodes, index).filter((t) => t !== END && t !== index));
  if (targets.size < 2) return [];
  const spills = [];
  for (const start of targets) {
    let at = start;
    while (at !== END && !asks(nodes[at]) && !nodes[at].interaction?.next) {
      const next = at + 1 < nodes.length ? at + 1 : END;
      if (targets.has(next)) { spills.push({ at, into: next }); break; }
      at = next;
    }
  }
  return spills;
}

/** The scene after the last branch, where the ways can meet again; END when there is none. */
export function meetingPoint(nodes, index) {
  const last = Math.max(...exitsOf(nodes, index).map((t) => (t === END ? -1 : t)));
  return last >= 0 && last + 1 < nodes.length ? nodes[last + 1].nodeId : END;
}

/** Branches of one question that differ by more than a scene: the count will move. */
export function unevenBranches(nodes, index) {
  const lengths = exitsOf(nodes, index).map((t) => (t === END ? 0 : longestToEnd(nodes, t)));
  if (lengths.some((l) => l === null) || lengths.length < 2) return false;
  return Math.max(...lengths) - Math.min(...lengths) > 1;
}

/**
 * Words for one language only: never another language's text or audio, the
 * same rule as the narration (utils/narration.js). An option without words in
 * this language still has its picture.
 */
export function wordsIn(words, language) {
  const entry = words?.[language];
  return { text: String(entry?.text || ''), audioUrl: String(entry?.audioUrl || '') };
}

/** "Scene 3 of 5", "of up to 5", or just "Scene 3": current is 1-based, total null when unknown. */
export function sceneCount({ steps, index, scenes }) {
  if (!steps) return { current: index + 1, total: scenes.length, upTo: false };
  return { current: steps.visited.length, total: steps.total, upTo: true };
}
