import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MediatedSession from './MediatedSession';

// The keys, not the words: what is checked is which message, not its wording.
vi.mock('react-i18next', async (real) => ({ ...await real(), useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }) }));
vi.mock('qrcode.react', () => ({ QRCodeCanvas: ({ value }) => <div data-testid="qr">{value}</div> }));

const code = 'c'.repeat(43);
const data = {
  code: 'K7QX',
  stories: [{ storyId: 's1', available: true, title: 'A praia' }],
  groupStories: [{ storyId: 's1', available: true, title: 'A praia' }, { storyId: 's2', available: false, title: '' }],
  lastPass: null,
};
const waiting = { passId: 'p1', storyId: 's1', mode: 'browser', status: 'waiting', claimBy: '2026-12-23T15:10:00Z', code };
const show = (api, more = {}, onSaveProfile = vi.fn()) => render(
  <MemoryRouter>
    <MediatedSession data={{ ...data, ...more }} api={api} groupId="g" participantId="c" onChanged={() => {}} onSaveProfile={onSaveProfile} />
  </MemoryRouter>,
);
const flush = () => act(async () => {});

describe('the mediated session panel', () => {
  it('offers each story the child may be given once, and starts with it', async () => {
    const api = { startPass: vi.fn().mockResolvedValue(waiting) };
    show(api);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.click(screen.getByLabelText('playModeAr'));
    fireEvent.click(screen.getByRole('button', { name: 'playStart' }));
    await flush();
    expect(api.startPass).toHaveBeenCalledWith({ storyId: 's1', mode: 'ar' });
  });

  it('puts the code in the QR code and nothing about the child', async () => {
    show({ startPass: vi.fn().mockResolvedValue(waiting) });
    fireEvent.click(screen.getByRole('button', { name: 'playStart' }));
    await flush();
    const link = screen.getByTestId('qr').textContent;
    expect(link).toBe(`${window.location.origin}/m#${code}`);
    expect(link).not.toContain('K7QX');
    expect(screen.getByRole('button', { name: 'playHere' })).toBeInTheDocument();
  });

  it('asks the child when the server says so, and sends the answer', async () => {
    const asked = Object.assign(new Error('409'), { response: { status: 409, data: { askChild: true } } });
    const api = { startPass: vi.fn().mockRejectedValueOnce(asked).mockRejectedValueOnce(asked).mockResolvedValue(waiting) };
    show(api);
    fireEvent.click(screen.getByRole('button', { name: 'playStart' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'consentChildNo' }));
    expect(screen.getByText('consentChildSaidNo')).toBeInTheDocument();
    expect(api.startPass).toHaveBeenCalledTimes(1);
    // Nothing was stored with a no: asked again next time.

    fireEvent.click(screen.getByRole('button', { name: 'playStart' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'consentChildNotPossible' }));
    await flush();
    expect(api.startPass).toHaveBeenLastCalledWith({ storyId: 's1', mode: 'browser', childAssent: 'not_possible' });
    expect(screen.getByTestId('qr')).toBeInTheDocument();
  });

  it('after a reload, can end an open code it can no longer show', async () => {
    const api = { endPass: vi.fn().mockResolvedValue({ ...waiting, code: undefined, status: 'ended', endReason: 'mediator' }) };
    show(api, { lastPass: { ...waiting, code: undefined } });
    expect(screen.queryByTestId('qr')).toBeNull();
    expect(screen.getByText('playCodeHidden')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'playEnd' }));
    await flush();
    expect(api.endPass).toHaveBeenCalledWith('p1');
    expect(screen.getByText('playEnded_mediator')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'playStartAnother' })).toBeInTheDocument();
  });

  it('asks, once it is over, whether to keep in the profile what was changed', async () => {
    const played = { calm: true, manualAdvance: false, muted: false, speechRate: 0.7, motionRate: 1, captions: 'subtitle', confirmChoice: true, remindSeconds: 0 };
    const api = { session: vi.fn().mockResolvedValue({ events: [{ type: 'settings', scene: 0, t: 5, settings: played }] }) };
    const save = vi.fn().mockResolvedValue();
    const ended = { ...waiting, code: undefined, status: 'ended', endReason: 'completed', sessionId: 'x1' };
    show(api, { lastPass: ended, settings: { calm: true, speechRate: 0.7, volume: 0.5 } }, save);
    await flush();
    expect(api.session).toHaveBeenCalledWith('x1');
    // Only the captions changed: calm made the other two what they were.
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'playDriftKeep' }));
    await flush();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ calm: true, speechRate: 0.7, volume: 0.5, captions: 'subtitle' }));
    expect(screen.queryByText('playDriftTitle')).toBeNull();
  });

  it('asks nothing when the session played the profile as it was', async () => {
    const played = { calm: false, manualAdvance: false, muted: false, speechRate: 1, motionRate: 1, captions: 'author', confirmChoice: false, remindSeconds: 20 };
    const api = { session: vi.fn().mockResolvedValue({ events: [{ type: 'settings', scene: 0, t: 5, settings: played }] }) };
    show(api, { lastPass: { ...waiting, code: undefined, status: 'ended', endReason: 'left', sessionId: 'x2' }, settings: null });
    await flush();
    expect(screen.queryByText('playDriftTitle')).toBeNull();
    expect(screen.getByText('playEnded_left')).toBeInTheDocument();
  });

  it('says when there is nothing to start with', () => {
    show({}, { stories: [], groupStories: [] });
    expect(screen.getByText('playNoStories')).toBeInTheDocument();
  });
});
