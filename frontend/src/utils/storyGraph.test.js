import { describe, expect, it } from 'vitest';
import { END, toNodes, exitsOf, nextOf, longestToEnd, validate, levels, meetingPoint, spillsOf, unevenBranches } from './storyGraph';
import { RULES, confirmsChoice, remindAfter, mayUseDefault } from './interactionRules';

const pic = { url: 'https://x/p.png' };
const opt = (optionId, next, text = optionId) => ({ optionId, next, label: { pt: { text } }, pictogram: pic });
const node = (nodeId, interaction) => ({ sceneId: nodeId, nodeId, interaction });
// a asks; the beach (b) goes on to c, the park ends.
const story = () => toNodes([
  node('a', { kind: 'choice', options: [opt('praia', 'b'), opt('parque', 'end')] }),
  node('b'),
  node('c'),
].map((n, order) => ({ ...n, order })));
const codes = (nodes) => validate(nodes).map((p) => `${p.nodeId}:${p.code}`);

describe('the graph', () => {
  it('reads a linear story as the list in order, even without node ids', () => {
    const nodes = toNodes([{ sceneId: 'x', order: 1 }, { sceneId: 'w', order: 0 }]);
    expect(nodes.map((n) => [n.sceneId, n.nodeId])).toEqual([['w', 'n0'], ['x', 'n1']]);
    expect([nextOf(nodes, 0), nextOf(nodes, 1)]).toEqual([1, END]);
    expect(longestToEnd(nodes, 0)).toBe(2);
    expect(codes(nodes)).toEqual([]);
  });

  it('follows the answer, and ends on one that is not there or leads to a scene that is gone', () => {
    const nodes = story();
    expect(nextOf(nodes, 0, 'praia')).toBe(1);
    expect(nextOf(nodes, 0, 'parque')).toBe(END);
    expect(nextOf(nodes, 0, 'nada')).toBe(END);
    nodes[1].interaction = { kind: 'none', next: 'sumiu' };
    expect(exitsOf(nodes, 1)).toEqual([END]);
  });

  it('counts the longest way to an end, and gives up on it when a loop is in reach', () => {
    const nodes = story();
    expect([longestToEnd(nodes, 0), longestToEnd(nodes, 1), longestToEnd(nodes, 2)]).toEqual([3, 2, 1]);
    nodes[2].interaction = { kind: 'none', next: 'a' };
    expect(longestToEnd(nodes, 0)).toBeNull();
    expect(longestToEnd(nodes, 2)).toBeNull();
  });

  it('says what keeps a story from being published, as the server does', () => {
    expect(codes(story())).toEqual([]);
    const loose = story();
    loose[0].interaction.options[0].next = 'c';
    expect(codes(loose)).toEqual(['b:unreachable']);
    const trap = story();
    trap[0].interaction.options[1].next = 'b';
    trap[2].interaction = { kind: 'none', next: 'a' };
    expect(codes(trap)).toEqual(['a:no_end', 'b:no_end', 'c:no_end']);
    const bare = story();
    bare[0].interaction.options = [{ ...opt('x', 'b'), pictogram: null, label: {} }];
    expect(codes(bare)).toEqual(expect.arrayContaining(['a:options_count', 'a:option_label', 'a:option_pictogram']));
    const lost = story();
    lost[1].interaction = { kind: 'none', next: 'zz' };
    expect(codes(lost)).toContain('b:unknown_target');
  });

  it('lays the map out by steps from the first scene, and sees branches of very different length', () => {
    const nodes = story();
    expect(levels(nodes)).toEqual([0, 1, 2]);
    expect(unevenBranches(nodes, 0)).toBe(true); // 2 scenes against none
    nodes[0].interaction.options[1].next = 'c';
    expect(unevenBranches(nodes, 0)).toBe(false);
  });
});

describe('the rules', () => {
  it('are numbers to change in one place', () => {
    expect(RULES).toMatchObject({ maxOptions: 3, remindSeconds: 20 });
  });

  it('ask for a second tap in calm mode unless someone chose otherwise', () => {
    expect([confirmsChoice({}, true), confirmsChoice({}, false)]).toEqual([true, false]);
    expect([confirmsChoice({ confirmChoice: false }, true), confirmsChoice({ confirmChoice: true }, false)]).toEqual([false, true]);
  });

  it('repeat the question after 20 s outside calm mode, never in it, or as chosen', () => {
    expect([remindAfter({}, false), remindAfter({}, true)]).toEqual([20, 0]);
    expect([remindAfter({ remindSeconds: 0 }, false), remindAfter({ remindSeconds: 40 }, true)]).toEqual([0, 40]);
    expect(remindAfter({ remindSeconds: 7 }, false)).toBe(20);
  });

  it('never take the default option in calm mode or for a visitor who decides', () => {
    const asked = { defaultOption: 'praia' };
    expect(mayUseDefault(asked, { calm: false, manualAdvance: false })).toBe(true);
    expect(mayUseDefault(asked, { calm: true, manualAdvance: false })).toBe(false);
    expect(mayUseDefault(asked, { calm: false, manualAdvance: true })).toBe(false);
    expect(mayUseDefault({}, { calm: false, manualAdvance: false })).toBe(false);
  });
});

describe('answers that run into each other', () => {
  const ask = (...to) => ({ kind: 'choice', options: to.map((next, i) => ({ optionId: `o${i}`, next })) });
  const story = (links, question) => toNodes(['a', 'b', 'c', 'd', 'e'].map((id, order) => ({ nodeId: id, order, interaction: id === 'a' ? question : links[id] ? { kind: 'none', next: links[id] } : null })));
  it('sees the next answer’s scene waiting in the list', () => {
    const nodes = story({}, ask('b', 'c', 'd'));
    expect(spillsOf(nodes, 0)).toEqual([{ at: 1, into: 2 }, { at: 2, into: 3 }]);
    expect(meetingPoint(nodes, 0)).toBe('e');
  });
  it('follows a branch of two scenes, and leaves alone what the author linked', () => {
    expect(spillsOf(story({}, ask('b', 'd')), 0)).toEqual([{ at: 2, into: 3 }]);
    expect(spillsOf(story({ b: 'e', c: 'e' }, ask('b', 'c', 'd')), 0)).toEqual([]);
    expect(spillsOf(story({ b: 'c' }, ask('b', 'c')), 0)).toEqual([]);
  });
  it('has nothing to say of one way, and meets at the end when no scene is left', () => {
    expect(spillsOf(story({}, ask('b', 'b')), 0)).toEqual([]);
    expect(meetingPoint(story({}, ask('d', 'e')), 0)).toBe(END);
  });
});
