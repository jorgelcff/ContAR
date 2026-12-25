import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The MIT licence only asks for one thing: that its text and the author's name
// travel with the copies. A credit on the screen alone does not do that.
describe('third-party notices', () => {
  const text = readFileSync('public/licenses.txt', 'utf8');
  it('carry the whole VALID and Rocketbox licences', () => {
    expect(text).toContain('Copyright (c) 2022 Tiffany Do');
    expect(text).toContain('Copyright (c) 2020 Microsoft');
    expect(text.match(/THE SOFTWARE IS PROVIDED/g)).toHaveLength(2);
    expect(text).toContain('The above copyright notice and this permission notice shall be included');
    expect(text).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
  });
});
