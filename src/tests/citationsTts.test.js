import { describe, it, expect } from 'vitest';
import { linkifyInlineCitations, preprocessTextForTTS } from '../utils/citations';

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

describe('linkifyInlineCitations', () => {
  it('links markers of listed (public) sources and drops the rest, since course documents are private', () => {
    const sources = [{ citation_id: 2, provider: 'arxiv', title: 'Bài báo' }];
    expect(linkifyInlineCitations('Theo [1] và [2], còn `a[1]` giữ nguyên.', sources))
      .toBe('Theo và [2](#source-2), còn `a[1]` giữ nguyên.');
    expect(linkifyInlineCitations('Không còn [1] nào [3].')).toBe('Không còn nào.');
    expect(linkifyInlineCitations(null)).toBe('');
  });
});
