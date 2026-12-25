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
  sessionLabel?: string;
}): { sectionXml: string; previewText: string } {
  const { config, plan, notice, citations, sessionLabel = '등교' } = params;
  const isDismissal = plan.direction === 'from_school';
  const blocks: string[] = [];
  const previewLines: string[] = [notice.documentTitle];

  blocks.push(buildParagraph('가 정 통 신 문', { paraPrIDRef: 1, charPrIDRef: 2 }));
  blocks.push(buildParagraph(notice.documentTitle, { paraPrIDRef: 1, charPrIDRef: 1 }));
  blocks.push(
    buildParagraph(
      `발신: ${config.schoolName}장 | 구분: ${sessionLabel} | 비상연락처: ${config.emergencyContact || '학교 행정실'}`,
      { paraPrIDRef: 2, charPrIDRef: 5 }
    )
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  blocks.push(buildParagraph(notice.schoolGreeting, { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph(notice.operationPeriodNote, { paraPrIDRef: 0, charPrIDRef: 5 }));
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  blocks.push(
    buildParagraph(
      `1. 호차별 정류장 위치 및 ${isDismissal ? '하차' : '탑승'} 시간표 (${sessionLabel})`,
      { paraPrIDRef: 0, charPrIDRef: 2 }
    )
  );

  const scheduleRows: TableCellSpec[][] = [
    [
      { text: '호차', isHeader: true, align: 'center' },
      { text: '순번', isHeader: true, align: 'center' },
      { text: '정류장명', isHeader: true, align: 'center' },
      { text: isDismissal ? '하차 예정' : '탑승 시각', isHeader: true, align: 'center' },
      { text: '승·하차 위치 안내', isHeader: true, align: 'center' },
    ],
  ];

  plan.buses.forEach((bus) => {
    const busDisplay = bus.plateNumber ? `${bus.busLabel}\n(${bus.plateNumber})` : bus.busLabel;

    if (isDismissal) {
      scheduleRows.push([
        { text: busDisplay, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
        { text: '출발', align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
        { text: `${config.schoolName} 출발`, align: 'left', borderFillIDRef: 4, charPrIDRef: 3 },
        { text: bus.firstBoardingTime, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
        {
          text: `최종 정류장 ${bus.schoolArrivalTime} 하차 예정 (약 ${bus.totalRideMinutes}분 소요)`,
          align: 'left',
          borderFillIDRef: 4,
        },
      ]);
    }

    bus.stops.forEach((stop, sIdx) => {
      scheduleRows.push([
        { text: busDisplay, align: 'center', charPrIDRef: 3 },
        { text: String(sIdx + 1), align: 'center' },
        { text: stop.stopName, align: 'left' },
        { text: stop.boardingTime, align: 'center', charPrIDRef: 3 },
        { text: stop.boardingNote || stop.areaHint || '-', align: 'left' },
      ]);
    });

    if (!isDismissal) {
      scheduleRows.push([
        { text: busDisplay, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
        { text: '도착', align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
        { text: `${config.schoolName} 도착`, align: 'left', borderFillIDRef: 4, charPrIDRef: 3 },
        { text: bus.schoolArrivalTime, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
        {
          text: `첫 정류장 ${bus.firstBoardingTime} 출발 (약 ${bus.totalRideMinutes}분 소요)`,
          align: 'left',
          borderFillIDRef: 4,
        },
      ]);
    }
  });

  blocks.push(
    buildTable({
      colWidths: [13, 8, 27, 13, 39],
      rows: scheduleRows,
      tableId: 2001,
    })
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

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

  blocks.push(
    buildParagraph('3. 차량 지연·결원 시 비상 연락 절차', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );
  blocks.push(buildParagraph(notice.emergencyProtocol, { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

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
