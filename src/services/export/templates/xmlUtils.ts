/**
 * OWPML (KS X 6101) HWPX XML 유틸리티
 * - A4 폭: 59528 HWPUNIT (210mm), 높이: 84188 HWPUNIT (297mm)
 * - 공문 여백: 위 20mm(5669), 아래 10mm(2835), 좌우 20mm(5669), 머리말/꼬리말 10mm(2835)
 * - 본문 가용 폭: 59528 - 5669*2 = 48190 HWPUNIT
 */

export const A4_CONTENT_WIDTH = 48190;

/** XML 특수문자 이스케이프 및 불법 제어문자 제거 */
export function escapeXml(raw: string | number | undefined | null): string {
  const str = String(raw ?? '')
    // XML 1.0 불가 제어문자 제거 (TAB/LF/CR 제외)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ParagraphOptions {
  paraPrIDRef?: number;
  charPrIDRef?: number;
  pageBreak?: boolean;
}

/**
 * 단일 텍스트 문단(<hp:p>) 생성
 */
export function buildParagraph(
  text: string,
  options: ParagraphOptions = {}
): string {
  const { paraPrIDRef = 0, charPrIDRef = 0, pageBreak = false } = options;
  const pb = pageBreak ? '1' : '0';
  return `<hp:p id="0" paraPrIDRef="${paraPrIDRef}" styleIDRef="0" pageBreak="${pb}" columnBreak="0" merged="0"><hp:run charPrIDRef="${charPrIDRef}"><hp:t>${escapeXml(text)}</hp:t></hp:run></hp:p>`;
}

export interface TableCellSpec {
  text: string;
  isHeader?: boolean;
  align?: 'left' | 'center' | 'right';
  charPrIDRef?: number;
  borderFillIDRef?: number;
}

/**
 * OWPML 표준 표(<hp:tbl>) 생성
 * - colWidths의 합은 A4_CONTENT_WIDTH(48190) 이내로 자동 정규화
 */
export function buildTable(params: {
  colWidths: number[];
  rows: TableCellSpec[][];
  tableId?: number;
}): string {
  const { colWidths, rows, tableId = 1000 } = params;
  const rowCnt = rows.length;
  const colCnt = colWidths.length;

  // 폭 합계를 A4_CONTENT_WIDTH에 정확히 맞춤
  const sumRaw = colWidths.reduce((a, b) => a + b, 0) || 1;
  const scaled = colWidths.map((w) => Math.floor((w / sumRaw) * A4_CONTENT_WIDTH));
  const diff = A4_CONTENT_WIDTH - scaled.reduce((a, b) => a + b, 0);
  if (scaled.length > 0) {
    scaled[scaled.length - 1] += diff;
  }

  const rowHeight = 2000;
  const totalHeight = Math.max(rowHeight, rowCnt * rowHeight);

  const trXml = rows
    .map((cells, rIdx) => {
      const tcXml = cells
        .slice(0, colCnt)
        .map((cell, cIdx) => {
          const borderFill = cell.borderFillIDRef ?? (cell.isHeader ? 4 : 3);
          const paraPr =
            cell.align === 'center'
              ? 1
              : cell.align === 'right'
                ? 2
                : cell.isHeader
                  ? 1
                  : 0;
          const charPr = cell.charPrIDRef ?? (cell.isHeader ? 3 : 4);
          const lines = String(cell.text ?? '').split('\n');
          const subParagraphs = lines
            .map(
              (line) =>
                `<hp:p id="0" paraPrIDRef="${paraPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${charPr}"><hp:t>${escapeXml(line)}</hp:t></hp:run></hp:p>`
            )
            .join('');

          return `<hp:tc name="" header="${cell.isHeader ? '1' : '0'}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${borderFill}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${subParagraphs}</hp:subList><hp:cellAddr colAddr="${cIdx}" rowAddr="${rIdx}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${scaled[cIdx]}" height="${rowHeight}"/><hp:cellMargin left="140" right="140" top="90" bottom="90"/></hp:tc>`;
        })
        .join('');
      return `<hp:tr>${tcXml}</hp:tr>`;
    })
    .join('');

  return `<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0"><hp:tbl id="${tableId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="3" noAdjust="0"><hp:sz width="${A4_CONTENT_WIDTH}" widthRelTo="ABSOLUTE" height="${totalHeight}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="120" bottom="180"/><hp:inMargin left="140" right="140" top="90" bottom="90"/>${trXml}</hp:tbl></hp:run></hp:p>`;
}

/**
 * 섹션 루트 래퍼(<hs:sec>) 및 A4 공문 용지 설정(secPr)
 */
export function wrapSectionDocument(bodyParagraphsXml: string): string {
  const secPrXml = `<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY"><hp:margin header="2835" footer="2835" gutter="0" left="5669" right="5669" top="5669" bottom="2835"/></hp:pagePr><hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr><hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill></hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run></hp:p>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:ooxmlchart="http://www.hancom.co.kr/hwpml/2016/ooxmlchart" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0">
${secPrXml}
${bodyParagraphsXml}
</hs:sec>`;
}
