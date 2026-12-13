import JSZip from 'jszip';

// Helper chuyển đổi số cột (0-indexed) thành mã chữ cái Excel: A, B, C... AA, AB...
function colName(n) {
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

const MAX_CELL_CHARS = 32767;
const CUT_MARKER = '… [đã cắt bớt]';

// Helper escape ký tự đặc biệt cho XML
function escapeXml(text) {
  if (text === null || text === undefined) return '';
  const raw = String(text);
  // Excel refuses a cell longer than 32,767 characters and offers to "repair" the file.
  const capped = raw.length > MAX_CELL_CHARS
    ? raw.slice(0, MAX_CELL_CHARS - CUT_MARKER.length) + CUT_MARKER
    : raw;
  return capped
    // XML 1.0 cannot hold these: control characters, unpaired surrogates, U+FFFE/U+FFFF.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    // Keep valid surrogate pairs (emoji), drop unpaired halves. No lookbehind: older
    // Safari cannot parse it and would fail to load every page importing this file.
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (match) => (match.length === 2 ? match : ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}


/**
 * Dựng và tải xuống file Excel (.xlsx) chuẩn OpenXML hoàn toàn ở phía client.
 * Hỗ trợ tạo 1 Sheet hoặc Nhiều Sheet (Multi-Sheet).
 * Tương thích 100% với Microsoft Excel, Google Sheets, LibreOffice.
 */
export async function downloadXlsx({
  filename = 'export.xlsx',
  sheetName = 'Sheet1',
  titleRows = [],
  headers = [],
  rows = [],
  colWidths = [],
  wrapCols = [],
  centerCols = [],
  sheets = null
}) {
  const zip = new JSZip();

  // Chuẩn hóa danh sách sheets cần tạo
  const sheetsToProcess = Array.isArray(sheets) && sheets.length > 0
    ? sheets
    : [{ sheetName, titleRows, headers, rows, colWidths, wrapCols, centerCols }];

  // 1. [Content_Types].xml
  const sheetOverridesXml = sheetsToProcess.map((_, idx) =>
    `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join('\n  ');

  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverridesXml}
</Types>`);

  // 2. _rels/.rels
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);

  // 3. xl/_rels/workbook.xml.rels
  const sheetRelsXml = sheetsToProcess.map((_, idx) =>
    `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
  ).join('\n  ');
  const stylesRelId = `rId${sheetsToProcess.length + 1}`;

  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetRelsXml}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);

  // 4. xl/workbook.xml
  const sheetsTagsXml = sheetsToProcess.map((s, idx) => {
    const safeSheetName = (s.sheetName || `Sheet${idx + 1}`).replace(/[:\/\\?*\[\]]/g, '_').slice(0, 31);
    return `<sheet name="${escapeXml(safeSheetName)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`;
  }).join('\n    ');

  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheetsTagsXml}
  </sheets>
</workbook>`);

  // 5. xl/styles.xml (Định dạng font Arial, viền Slate, hỗ trợ wrapText tự động xuống dòng)
  zip.file('xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="10"/><name val="Arial"/></font> <!-- 0: normal -->
    <font><b/><sz val="10"/><name val="Arial"/></font> <!-- 1: bold -->
    <font><b/><sz val="14"/><name val="Arial"/><color rgb="FF0F172A"/></font> <!-- 2: title lớn -->
    <font><i/><sz val="9.5"/><name val="Arial"/><color rgb="FF64748B"/></font> <!-- 3: subtitle nghiêng -->
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill> <!-- 2: header slate-100 -->
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill> <!-- 3: row alt slate-50 -->
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="8">
    <!-- 0: normal -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <!-- 1: bold -->
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <!-- 2: title (bold 14pt) -->
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <!-- 3: subtitle (italic 9.5pt) -->
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <!-- 4: table header (bold, slate-100 fill, border, center, wrapText) -->
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <!-- 5: data cell standard (top-left, no wrap) -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment vertical="top" wrapText="0"/>
    </xf>
    <!-- 6: data cell multiline (top-left, wrapText=1) -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment vertical="top" wrapText="1"/>
    </xf>
    <!-- 7: data cell center (top-center, no wrap) -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="top" wrapText="0"/>
    </xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`);

  // 6. Dựng từng sheet XML
  sheetsToProcess.forEach((s, sIdx) => {
    let colsXml = '';
    if (Array.isArray(s.colWidths) && s.colWidths.length > 0) {
      colsXml = '<cols>' + s.colWidths.map((w, idx) =>
        `<col min="${idx + 1}" max="${idx + 1}" width="${w || 15}" customWidth="1"/>`
      ).join('') + '</cols>';
    }

    let sheetDataXml = '';
    let rowNumber = 1;

    // Title rows
    if (Array.isArray(s.titleRows) && s.titleRows.length > 0) {
      s.titleRows.forEach(tRow => {
        sheetDataXml += `<row r="${rowNumber}">`;
        if (Array.isArray(tRow)) {
          tRow.forEach((cell, cIdx) => {
            if (cell !== null && cell !== undefined && cell !== '') {
              const cellRef = colName(cIdx) + rowNumber;
              const styleIdx = (rowNumber === 1) ? 2 : 1;
              sheetDataXml += `<c r="${cellRef}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
            }
          });
        } else if (typeof tRow === 'string') {
          const cellRef = 'A' + rowNumber;
          const styleIdx = (rowNumber === 1) ? 2 : (rowNumber === 2 ? 1 : 3);
          sheetDataXml += `<c r="${cellRef}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(tRow)}</t></is></c>`;
        }
        sheetDataXml += '</row>';
        rowNumber++;
      });
      // Dòng cách trống
      sheetDataXml += `<row r="${rowNumber}"/>`;
      rowNumber++;
    }

    // Header row
    if (Array.isArray(s.headers) && s.headers.length > 0) {
      sheetDataXml += `<row r="${rowNumber}">`;
      s.headers.forEach((h, cIdx) => {
        const cellRef = colName(cIdx) + rowNumber;
        sheetDataXml += `<c r="${cellRef}" t="inlineStr" s="4"><is><t xml:space="preserve">${escapeXml(h)}</t></is></c>`;
      });
      sheetDataXml += '</row>';
      rowNumber++;
    }

    // Data rows
    if (Array.isArray(s.rows) && s.rows.length > 0) {
      s.rows.forEach(r => {
        sheetDataXml += `<row r="${rowNumber}">`;
        r.forEach((cell, cIdx) => {
          const cellRef = colName(cIdx) + rowNumber;
          const isWrap = Array.isArray(s.wrapCols) && s.wrapCols.includes(cIdx);
          const isCenter = Array.isArray(s.centerCols) && s.centerCols.includes(cIdx);
          const styleIdx = isWrap ? 6 : (isCenter ? 7 : 5);

          if (cell === null || cell === undefined || cell === '') {
            sheetDataXml += `<c r="${cellRef}" s="${styleIdx}"/>`;
          } else if (typeof cell === 'number') {
            sheetDataXml += `<c r="${cellRef}" t="n" s="${styleIdx}"><v>${cell}</v></c>`;
          } else {
            sheetDataXml += `<c r="${cellRef}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
          }
        });
        sheetDataXml += '</row>';
        rowNumber++;
      });
    }

    zip.file(`xl/worksheets/sheet${sIdx + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  <sheetData>${sheetDataXml}</sheetData>
</worksheet>`);
  });

  // Tạo Blob và trigger download trực tiếp trên browser
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });

  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  a.remove();
}
