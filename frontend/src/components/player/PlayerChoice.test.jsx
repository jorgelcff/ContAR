import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import PlayerChoice from './PlayerChoice';
import { useViewerPrefs } from '../../store/useViewerPrefs';
import { DEFAULT_PREFS } from '../../utils/viewerPrefs';

// No device voice here: a question is "said" at once, and its options appear.
const option = (optionId, text) => ({ optionId, next: '', label: { pt: { text } }, pictogram: { url: `https://x/${optionId}.png`, credit: 'ARASAAC' } });
const question = (extra = {}) => ({
  nodeId: 'q', kind: 'choice', prompt: { pt: { text: 'Para onde vamos?' } },
  options: [option('praia', 'Praia'), option('parque', 'Parque'), option('casa', 'Casa')], defaultOption: '', ...extra,
});

async function show(q = question(), playback = {}) {
  const answer = vi.fn();
  const note = vi.fn();
  const props = { question: q, answer, note, isHeld: false, narration: { language: 'pt' }, steps: { visited: [0] }, ...playback };
  const view = render(<PlayerChoice playback={props} />);
  // Inside act() React renders when the block ends: without this, the options
  // would "open" only after a long advance, and the wait start from there.
  await act(async () => {});
  return { answer, note, view, rerender: (more) => view.rerender(<PlayerChoice playback={{ ...props, ...more }} />) };
}
const cards = () => screen.getAllByRole('button').filter((b) => b.classList.contains('escolha-cartao'));
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(700); });

describe('a question in the player', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useViewerPrefs.setState({ ...DEFAULT_PREFS, calm: false });
  });
  afterEach(() => vi.useRealTimers());

  it('shows the options in the author\'s order, the first one focused, with their credit once', async () => {
    await show();
    await act(async () => {});
    expect(cards().map((c) => c.textContent)).toEqual(['Praia', 'Parque', 'Casa']);
    expect(document.activeElement).toBe(cards()[0]);
    expect(screen.getAllByText('ARASAAC')).toHaveLength(1);
  });

  it('chooses with one tap, and hides the others in place', async () => {
    const { answer } = await show();
    await act(async () => {});
    fireEvent.click(cards()[1]);
    expect(cards()[0].closest('li')).toHaveClass('escolha-outra');
    await settle();
    expect(answer).toHaveBeenCalledWith('parque', { auto: false });
  });

  it('asks for a second tap when confirming is on, and the first one only selects', async () => {
    useViewerPrefs.setState({ confirmChoice: true });
    const { answer, note } = await show();
    await act(async () => {});
    fireEvent.click(cards()[2]);
    await settle();
    expect(answer).not.toHaveBeenCalled();
    expect(cards()[2]).toHaveAttribute('aria-pressed', 'true');
    expect(note).toHaveBeenCalledWith('option_heard', { optionId: 'casa' });
    fireEvent.click(cards()[2]);
    await settle();
    expect(answer).toHaveBeenCalledWith('casa', { auto: false });
  });

  it('moves between options with the arrows, without the player hearing them', async () => {
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    await show();
    await act(async () => {});
    fireEvent.keyDown(cards()[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cards()[1]);
    fireEvent.keyDown(cards()[1], { key: 'ArrowLeft' });
    fireEvent.keyDown(cards()[0], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(cards()[2]);
    expect(onWindow).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindow);
  });

  it('asks again once, after the chosen wait', async () => {
    const { note } = await show();
    await act(async () => { await vi.advanceTimersByTimeAsync(20500); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(note.mock.calls.filter(([type]) => type === 'reminded')).toHaveLength(1);
  });

  it('never asks again when turned off', async () => {
    useViewerPrefs.setState({ remindSeconds: 0 });
    const { note } = await show();
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(note).not.toHaveBeenCalledWith('reminded');
  });

  it('takes the default option after 60 s, as no answer', async () => {
    const { answer } = await show(question({ defaultOption: 'parque' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(59000); });
    expect(answer).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await settle();
    expect(answer).toHaveBeenCalledWith('parque', { auto: true });
  });

  it('never takes the default in calm mode nor for a visitor who decides', async () => {
    useViewerPrefs.setState({ calm: true });
    const calm = await show(question({ defaultOption: 'parque' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(300000); });
    expect(calm.answer).not.toHaveBeenCalled();
    calm.view.unmount();

    useViewerPrefs.setState({ calm: false, manualAdvance: true });
    const manual = await show(question({ defaultOption: 'parque' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(300000); });
    expect(manual.answer).not.toHaveBeenCalled();
  });

  it('does not count the time it is paused', async () => {
    const { answer, rerender } = await show(question({ defaultOption: 'parque' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(50000); });
    rerender({ isHeld: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(300000); });
    expect(answer).not.toHaveBeenCalled();
    rerender({ isHeld: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(11000); });
    await settle();
    expect(answer).toHaveBeenCalledWith('parque', { auto: true });
  });

  it('offers a big button for a tap question, which answers without an option', async () => {
    const { answer } = await show({ nodeId: 't', kind: 'tap', prompt: { pt: { text: 'Toque na Lia' } }, options: [] });
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /choiceTapCharacter/ }));
    await settle();
    expect(answer).toHaveBeenCalledWith('', { auto: false });
  });

  it('shows no words from another language', async () => {
    await show(undefined, { narration: { language: 'en' } });
    await act(async () => {});
    expect(cards().map((c) => c.textContent)).toEqual(['', '', '']);
    expect(cards()[0]).toHaveAccessibleName('choiceOption');
    expect(screen.queryByText('Para onde vamos?')).toBeNull();
  });
});
