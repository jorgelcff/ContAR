import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import InteractionDialog from './InteractionDialog';
import { useSceneStore } from '../../store/useSceneStore';
import * as api from '../../api/sceneApi';

// The keys, not the words: what is checked is which message, not its wording.
vi.mock('react-i18next', async (real) => ({ ...await real(), useTranslation: () => ({ t: (key) => key, i18n: { language: 'pt' } }) }));
vi.mock('../../api/sceneApi', () => ({
  getPictogramConfig: vi.fn(),
  importArasaacPictogram: vi.fn(),
  searchPictograms: vi.fn(),
  uploadImage: vi.fn(),
}));

const copy = (ref) => ({ source: 'arasaac', ref, url: `https://cdn.example/${ref}.png`, license: 'CC BY-NC-SA', credit: 'ARASAAC' });
const flush = () => act(async () => {});
const open = (interaction = null) => {
  useSceneStore.setState({
    storyScenes: [
      { sceneId: 'a', nodeId: 'aaaa1111', interaction },
      { sceneId: 'b', nodeId: 'bbbb2222' },
    ],
    sceneTitlesById: { a: 'Pergunta', b: 'Praia' },
  });
  return render(<InteractionDialog index={0} onClose={() => {}} />);
};

// jsdom has <dialog> but not showModal, and a dialog that is not open is hidden.
HTMLDialogElement.prototype.showModal ||= function showModal() { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close ||= function close() { this.removeAttribute('open'); };

beforeEach(() => {
  vi.clearAllMocks();
  api.getPictogramConfig.mockResolvedValue({ arasaac: { license: 'CC BY-NC-SA', credit: 'ARASAAC' } });
  api.importArasaacPictogram.mockImplementation(async (ref) => copy(ref));
  api.searchPictograms.mockResolvedValue([]);
});

describe('the question dialog', () => {
  it('gives yes and no their pictures, so only the destinations are left', async () => {
    // Drawn for ContAR: they need no copy, and are there with ARASAAC off too.
    api.getPictogramConfig.mockResolvedValue({ arasaac: null });
    const { container } = open();
    fireEvent.click(screen.getByRole('radio', { name: 'qKindYesNo' }));
    await flush();
    expect([...container.querySelectorAll('ol img')].map((i) => new URL(i.src).pathname)).toEqual(['/pictograms/yes.svg', '/pictograms/no.svg']);
    expect(screen.getByText('qYesNoPicturesHint')).toBeTruthy();
    expect(api.importArasaacPictogram).not.toHaveBeenCalled();
  });

  it('keeps a picture the card already has', async () => {
    const { container } = open({ kind: 'choice', prompt: {}, options: [
      { optionId: 'o1', label: {}, pictogram: { source: 'upload', url: 'https://cdn.example/mine.png' }, next: '' },
      { optionId: 'o2', label: {}, pictogram: null, next: '' },
    ] });
    fireEvent.click(screen.getByRole('radio', { name: 'qKindYesNo' }));
    await flush();
    expect([...container.querySelectorAll('ol img')].map((i) => new URL(i.src).pathname)).toEqual(['/mine.png', '/pictograms/no.svg']);
  });

  it('chooses a picture in a step of its own, searched already for the card’s words', async () => {
    api.searchPictograms.mockResolvedValue([{ ref: '2925', keyword: 'praia', preview: 'https://static.example/2925.png' }]);
    open({ kind: 'choice', prompt: {}, options: [
      { optionId: 'o1', label: { pt: { text: 'Praia', audioUrl: '' } }, pictogram: null, next: '' },
      { optionId: 'o2', label: {}, pictogram: null, next: '' },
    ] });
    fireEvent.click(screen.getAllByRole('button', { name: 'qPictureChoose' })[0]);
    await flush();
    // The list makes way for the step; the dialog keeps its size and a way back.
    expect(screen.getByRole('heading', { name: 'qPictureTitle' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'qKindChoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'qDone' })).toBeNull();
    expect(api.searchPictograms).toHaveBeenCalledWith('Praia', 'pt');

    fireEvent.click(screen.getByRole('button', { name: 'praia' }));
    await flush();
    expect(api.importArasaacPictogram).toHaveBeenCalledWith('2925');
    expect(screen.getByRole('button', { name: 'qDone' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'qPictureChange' })).toHaveLength(1);
  });
});
