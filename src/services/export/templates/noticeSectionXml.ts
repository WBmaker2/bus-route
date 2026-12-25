import type {
  BusConfig,
  BusRoutePlan,
  ParentNoticeAndManual,
  PlaceCitation,
} from '../../../types/busRoute';
import { buildParagraph, buildTable, wrapSectionDocument, type TableCellSpec } from './xmlUtils';

export function buildNoticeSectionXml(params: {
  config: BusConfig;
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  citations: PlaceCitation[];
}): { sectionXml: string; previewText: string } {
  const { config, plan, notice, citations } = params;
  const blocks: string[] = [];
  const previewLines: string[] = [notice.documentTitle];

  blocks.push(buildParagraph('가 정 통 신 문', { paraPrIDRef: 1, charPrIDRef: 2 }));
  blocks.push(buildParagraph(notice.documentTitle, { paraPrIDRef: 1, charPrIDRef: 1 }));
  blocks.push(
    buildParagraph(
      `발신: ${config.schoolName}장 | 비상연락처: ${config.emergencyContact || '학교 행정실'}`,
      { paraPrIDRef: 2, charPrIDRef: 5 }
    )
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 인사말
  blocks.push(buildParagraph(notice.schoolGreeting, { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph(notice.operationPeriodNote, { paraPrIDRef: 0, charPrIDRef: 5 }));
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 1. 호차별 정류장 탑승 시간 안내 표
  blocks.push(
    buildParagraph('1. 호차별 정류장 위치 및 탑승 시간표', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );

  const scheduleRows: TableCellSpec[][] = [
    [
      { text: '호차', isHeader: true, align: 'center' },
      { text: '순번', isHeader: true, align: 'center' },
      { text: '정류장명', isHeader: true, align: 'center' },
      { text: '탑승 시각', isHeader: true, align: 'center' },
      { text: '승차 위치 안내', isHeader: true, align: 'center' },
    ],
  ];

  plan.buses.forEach((bus) => {
    bus.stops.forEach((stop, sIdx) => {
      scheduleRows.push([
        { text: bus.busLabel, align: 'center', charPrIDRef: 3 },
        { text: String(sIdx + 1), align: 'center' },
        { text: stop.stopName, align: 'left' },
        { text: stop.boardingTime, align: 'center', charPrIDRef: 3 },
        { text: stop.boardingNote || stop.areaHint || '-', align: 'left' },
      ]);
    });
    scheduleRows.push([
      { text: bus.busLabel, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
      { text: '도착', align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
      { text: `${config.schoolName} 도착`, align: 'left', borderFillIDRef: 4, charPrIDRef: 3 },
      { text: bus.schoolArrivalTime, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
      {
        text: `첫 정류장 ${bus.firstBoardingTime} 출발 (약 ${bus.totalRideMinutes}분 소요)`,
        align: 'left',
        borderFillIDRef: 4,
      },
    ]);
  });

  blocks.push(
    buildTable({
      colWidths: [11, 8, 28, 13, 40],
      rows: scheduleRows,
      tableId: 2001,
    })
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 2. 학부모·학생 승하차 안전 수칙
  blocks.push(
    buildParagraph('2. 통학차량 승·하차 안전 수칙 (학부모 협조 사항)', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );
  notice.parentSafetyRules.forEach((rule, idx) => {
    blocks.push(buildParagraph(`${idx + 1}. ${rule}`, { paraPrIDRef: 0, charPrIDRef: 0 }));
    previewLines.push(`${idx + 1}. ${rule}`);
  });
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 3. 지연 및 비상 시 연락 절차
  blocks.push(
    buildParagraph('3. 차량 지연·결원 시 비상 연락 절차', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );
  blocks.push(buildParagraph(notice.emergencyProtocol, { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 맺음말
  blocks.push(buildParagraph(notice.closingNote, { paraPrIDRef: 1, charPrIDRef: 2 }));

  if (citations.length > 0) {
    blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));
    blocks.push(
      buildParagraph(
        `※ 정류장 위치 참고 출처: Google Maps (${citations.map((c) => c.name).join(', ')})`,
        { paraPrIDRef: 0, charPrIDRef: 5 }
      )
    );
  }

  return {
    sectionXml: wrapSectionDocument(blocks.join('\n')),
    previewText: previewLines.join('\n'),
  };
}
