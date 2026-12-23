import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getPlayAccess, playAccessFor, playCodeFrom, playerPath, playLink, setPlayAccess, subscribePlayAccess,
} from './playAccess';

const code = 'a'.repeat(20) + 'B-_'.repeat(5) + 'z'.repeat(8);

afterEach(() => setPlayAccess(null));

describe('the code in a link', () => {
  it('is read from the fragment only when it has the shape the server makes', () => {
    expect(code).toHaveLength(43);
    expect(playCodeFrom(`#${code}`)).toBe(code);
    expect(playCodeFrom(code)).toBe(code);
    expect(playCodeFrom('')).toBe('');
    expect(playCodeFrom(`#${code}x`)).toBe('');
    expect(playCodeFrom('#Pedro')).toBe('');
    expect(playCodeFrom(`#${code.slice(1)}%`)).toBe('');
  });

  it('is all the link carries', () => {
    expect(playLink('https://contar.app.br', code)).toBe(`https://contar.app.br/m#${code}`);
  });
});

describe('the access', () => {
  it('is for one story', () => {
    setPlayAccess({ token: 't', storyId: 's1', mode: 'browser' });
    expect(playAccessFor('s1')).toMatchObject({ token: 't' });
    expect(playAccessFor('s2')).toBeNull();
    expect(playAccessFor('')).toBeNull();
    setPlayAccess(null);
    expect(playAccessFor('s1')).toBeNull();
  });

  it('tells who listens, until they stop', () => {
    const heard = vi.fn();
    const stop = subscribePlayAccess(heard);
    setPlayAccess({ token: 't' });
    stop();
    setPlayAccess(null);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(getPlayAccess()).toBeNull();
  });

  it('opens the 2D player or the AR chooser', () => {
    expect(playerPath('s1', 'browser')).toBe('/story/s1');
    expect(playerPath('s1', 'ar')).toBe('/ar?storyId=s1');
  });
});
