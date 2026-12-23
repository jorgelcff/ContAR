const crypto = require('crypto');

/**
 * A story as a graph (docs/historias-interativas.md): every entry of
 * Story.scenes is a node, and its interaction says where each answer leads.
 * Linear stories are the case where every node leads to the next one in order,
 * which is what an entry without an interaction already does.
 *
 * The limits are design decisions to validate with specialists, not findings:
 * the literature consulted gives no number (section 1 of the document). They
 * live here, and in frontend/src/utils/interactionRules.js, and nowhere else.
 */
const RULES = { minOptions: 2, maxOptions: 3, maxNodes: 60, maxLabel: 60, maxPrompt: 300 };

const KINDS = ['none', 'tap', 'choice', 'yesno'];
const LANGUAGES = ['pt', 'en', 'es', 'fr'];
const END = 'end';
const ID_RE = /^[a-z0-9]{4,12}$/;
const URL_RE = /^https?:\/\/\S{1,500}$/;

// What the ARASAAC terms ask for, word for word (arasaac.org/terms-of-use,
// checked 2026-12-23). The site states no licence version, and none is added.
const ARASAAC = {
  license: 'CC BY-NC-SA',
  credit: 'Pictograms author: Sergio Palao. Origin: ARASAAC (http://www.arasaac.org). License: CC (BY-NC-SA). Owner: Government of Aragon (Spain)',
};

/** Off when ContAR may no longer use a non-commercial licence. */
const arasaacEnabled = () => process.env.ARASAAC_ENABLED !== 'false';

const newId = () => crypto.randomBytes(4).toString('hex').slice(0, 6);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const id = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : '');
const target = (v) => (v === END ? END : id(v));

/** { pt: { text, audioUrl }, … }, only the four languages and only what is said. */
function words(raw, max) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const language of LANGUAGES) {
    const entry = raw[language];
    const said = text(entry?.text, max);
    const audioUrl = typeof entry?.audioUrl === 'string' && URL_RE.test(entry.audioUrl) ? entry.audioUrl : '';
    if (said || audioUrl) out[language] = { text: said, audioUrl };
  }
  return out;
}

/**
 * Where a picture came from and under what licence. ARASAAC's licence and
 * credit are filled in here rather than trusted from the browser. The image is
 * always a copy ContAR serves: a child's device asks nothing of ARASAAC.
 */
function pictogram(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.url !== 'string' || !URL_RE.test(raw.url)) return null;
  if (raw.source === 'arasaac') {
    const ref = String(raw.ref ?? '');
    if (!arasaacEnabled() || !/^\d{1,8}$/.test(ref)) return null;
    return { source: 'arasaac', ref, url: raw.url, ...ARASAAC };
  }
  return { source: 'upload', ref: '', url: raw.url, license: text(raw.license, 80), credit: text(raw.credit, 160) };
}

function interaction(raw) {
  const kind = KINDS.includes(raw?.kind) ? raw.kind : 'none';
  const base = { kind, next: target(raw?.next), prompt: words(raw?.prompt, RULES.maxPrompt), options: [], defaultOption: '' };
  if (kind !== 'choice' && kind !== 'yesno') return base;
  const limit = kind === 'yesno' ? 2 : RULES.maxOptions;
  const seen = new Set();
  const options = (Array.isArray(raw.options) ? raw.options : []).slice(0, limit).map((option) => {
    let optionId = id(option?.optionId);
    if (!optionId || seen.has(optionId)) optionId = newId();
    seen.add(optionId);
    return {
      optionId,
      label: words(option?.label, RULES.maxLabel),
      pictogram: pictogram(option?.pictogram),
      next: target(option?.next),
    };
  });
  const defaultOption = options.some((o) => o.optionId === raw.defaultOption) ? raw.defaultOption : '';
  return { ...base, next: '', options, defaultOption };
}

/** Every entry with a node id, unique in the story, and its interaction made safe. */
function sanitizeNodes(entries) {
  const seen = new Set();
  return entries.map((entry) => {
    let nodeId = id(entry.nodeId);
    if (!nodeId || seen.has(nodeId)) {
      do nodeId = newId(); while (seen.has(nodeId));
    }
    seen.add(nodeId);
    return { ...entry, nodeId, interaction: interaction(entry.interaction) };
  });
}

/** 'linear' while nothing says otherwise: no interaction and no explicit link. */
function flowOf(nodes) {
  return nodes.some((n) => (n.interaction?.kind || 'none') !== 'none' || n.interaction?.next)
    ? 'branching' : 'linear';
}

/** Where each node can go: node ids, or END. '' means the next one in order. */
function exits(nodes, index) {
  const node = nodes[index];
  const inOrder = nodes[index + 1]?.nodeId || END;
  const resolve = (next) => (next ? next : inOrder);
  const kind = node.interaction?.kind || 'none';
  if (kind === 'choice' || kind === 'yesno') return (node.interaction.options || []).map((o) => resolve(o.next));
  return [resolve(node.interaction?.next)];
}

/**
 * What stops a story from being published, as [{ nodeId, code }]:
 * too_many_nodes, options_count, option_label, option_pictogram,
 * unknown_target, unreachable, no_end.
 */
function validate(nodes) {
  const problems = [];
  if (nodes.length > RULES.maxNodes) problems.push({ nodeId: '', code: 'too_many_nodes' });
  const position = new Map(nodes.map((n, i) => [n.nodeId, i]));
  const graph = nodes.map((node, i) => {
    const kind = node.interaction?.kind || 'none';
    if (kind === 'choice' || kind === 'yesno') {
      const options = node.interaction.options || [];
      const wanted = kind === 'yesno' ? [2, 2] : [RULES.minOptions, RULES.maxOptions];
      if (options.length < wanted[0] || options.length > wanted[1]) problems.push({ nodeId: node.nodeId, code: 'options_count' });
      if (options.some((o) => !Object.values(o.label || {}).some((w) => w.text))) problems.push({ nodeId: node.nodeId, code: 'option_label' });
      if (options.some((o) => !o.pictogram)) problems.push({ nodeId: node.nodeId, code: 'option_pictogram' });
    }
    const out = exits(nodes, i);
    if (out.some((t) => t !== END && !position.has(t))) problems.push({ nodeId: node.nodeId, code: 'unknown_target' });
    return out.filter((t) => t === END || position.has(t));
  });
  if (!nodes.length) return problems;

  // Reachable from the first scene.
  const reached = new Set([0]);
  const queue = [0];
  while (queue.length) {
    for (const t of graph[queue.shift()]) {
      if (t === END) continue;
      const i = position.get(t);
      if (!reached.has(i)) { reached.add(i); queue.push(i); }
    }
  }
  // Can reach an end: walked backwards from every node that leads to one.
  const ends = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    graph.forEach((out, i) => {
      if (!ends.has(i) && out.some((t) => t === END || ends.has(position.get(t)))) { ends.add(i); grew = true; }
    });
  }
  nodes.forEach((node, i) => {
    if (!reached.has(i)) problems.push({ nodeId: node.nodeId, code: 'unreachable' });
    else if (!ends.has(i)) problems.push({ nodeId: node.nodeId, code: 'no_end' });
  });
  return problems;
}

const optionsOf = (nodes) => new Map(nodes.flatMap((node) => (node.interaction?.options || [])
  .map((o) => [o.optionId, { nodeId: node.nodeId, label: o.label, pictogram: o.pictogram, next: o.next }])));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * How the options the story is losing or changing were, so that a session
 * recorded before keeps meaning what the child chose (section 7). Each entry
 * says up to which version it held.
 */
function retiredOptions(before, after, version) {
  const now = optionsOf(after);
  const retired = [];
  for (const [optionId, was] of optionsOf(before)) {
    const is = now.get(optionId);
    if (!is || !same(was.label, is.label) || !same(was.pictogram, is.pictogram) || was.next !== is.next) {
      retired.push({ optionId, untilVersion: version, removed: !is, ...was });
    }
  }
  return retired;
}

/**
 * An option as it was in a given version of the story: { option, changed,
 * removed }, or null when there is no record of it (a session from before this
 * existed). Never a guess.
 */
function optionAt(story, optionId, version) {
  const archived = (story.retiredOptions || [])
    .filter((r) => r.optionId === optionId && r.untilVersion >= version)
    .sort((a, b) => a.untilVersion - b.untilVersion)[0];
  const current = optionsOf(story.scenes || []).get(optionId);
  if (archived) return { option: archived, changed: Boolean(current), removed: !current };
  return current ? { option: current, changed: false, removed: false } : null;
}

module.exports = {
  RULES, KINDS, END, ARASAAC, arasaacEnabled, sanitizeNodes, flowOf, exits, validate, retiredOptions, optionAt, pictogram,
};
