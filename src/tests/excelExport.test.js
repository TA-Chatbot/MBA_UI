import { describe, it, expect, vi, beforeEach } from 'vitest';
import JSZip from 'jszip';
import { downloadXlsx } from '../utils/excelExport';

// The exported text is whatever students typed: it must land in cells as text.
async function exportAndReadSheet(options) {
  let blob = null;
  window.URL.createObjectURL = vi.fn((value) => { blob = value; return 'blob:x'; });
  window.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await downloadXlsx(options);
  const buffer = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsArrayBuffer(blob);
  });
  const zip = await JSZip.loadAsync(buffer);
  return { zip, sheet: await zip.file('xl/worksheets/sheet1.xml').async('string') };
}

describe('downloadXlsx', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('builds a workbook with the sheet, headers and rows', async () => {
    const { zip, sheet } = await exportAndReadSheet({
      filename: 'diem.xlsx', sheetName: 'Điểm', titleRows: ['BẢNG ĐIỂM'],
      headers: ['STT', 'Sinh viên', 'Điểm'], rows: [[1, 'student1', 85]],
    });
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining([
      '[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
    ]));
    expect(sheet).toContain('BẢNG ĐIỂM');
    expect(sheet).toContain('Sinh viên');
    expect(sheet).toContain('student1');
    expect(sheet).toMatch(/<v>85<\/v>/);
  });

  it('writes text that looks like a formula as plain text', async () => {
    const { sheet } = await exportAndReadSheet({
      headers: ['Câu hỏi'], rows: [['=HYPERLINK("http://evil.test","bấm")'], ['+1+1'], ['@SUM(A1)'], ['-2']],
    });
    expect(sheet).not.toMatch(/<f[ >]/);
    expect(sheet).toContain('=HYPERLINK(&quot;http://evil.test&quot;,&quot;bấm&quot;)');
    expect((sheet.match(/t="inlineStr"/g) || []).length).toBeGreaterThanOrEqual(5);
  });

  it('escapes markup, keeps line breaks and drops characters XML cannot hold', async () => {
    const { sheet } = await exportAndReadSheet({
      headers: ['Nội dung'], rows: [['a < b & c > d\ndòng hai\u000b\u0001']],
    });
    expect(sheet).toContain('a &lt; b &amp; c &gt; d\ndòng hai');
    expect(sheet).not.toMatch(/[\u0001\u000b]/);
  });

  it('keeps the file openable with an oversized cell, stray code units and markup in the sheet name', async () => {
    const { zip, sheet } = await exportAndReadSheet({
      sheetName: 'Hỏi & đáp <1>', headers: ['Trả lời'],
      rows: [['x'.repeat(40000)], ['lẻ \ud83d cặp \ufffe hết'], ['giữ emoji 😀']],
    });
    // Excel refuses cells longer than 32,767 characters.
    const longest = Math.max(...[...sheet.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1].length));
    expect(longest).toBeLessThanOrEqual(32767);
    expect(sheet).toContain('… [đã cắt bớt]');
    expect(sheet).toContain('lẻ  cặp  hết');
    expect(sheet).toContain('giữ emoji 😀');
    const workbook = await zip.file('xl/workbook.xml').async('string');
    expect(workbook).toContain('Hỏi &amp; đáp &lt;1&gt;');
  });
});
