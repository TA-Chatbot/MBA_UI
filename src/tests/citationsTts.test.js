import { describe, it, expect } from 'vitest';
import { preprocessTextForTTS } from '../utils/citations';

describe('preprocessTextForTTS', () => {
  // Read aloud, "[1]" and a trailing source list are noise.
  it('drops citations, linked citations and the source section', () => {
    expect(preprocessTextForTTS('Kết luận này đúng [1](#source-1).\n\nNguồn tham khảo:\n[1] file.pdf'))
      .toBe('Kết luận này đúng.');
    expect(preprocessTextForTTS('Ý chính [2] được nêu ở đây.')).toBe('Ý chính được nêu ở đây.');
  });

  it('keeps link text and tolerates empty input', () => {
    expect(preprocessTextForTTS('Xem [giáo trình](https://x.test/a) nhé.')).toBe('Xem giáo trình nhé.');
    expect(preprocessTextForTTS(null)).toBe('');
  });
});
