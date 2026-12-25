import type {
  BusConfig,
  ParentNoticeAndManual,
  PlaceCitation,
  RouteSessionState,
} from '../../../types/busRoute';
import { buildParagraph, buildTable, wrapSectionDocument, type TableCellSpec } from './xmlUtils';

/**
 * 등교 + 하교 1차 + 하교 2차 + 커스텀 차수 전체를 1부에 통합한 학부모 가정통신문 .hwpx 섹션 빌더
 */
export function buildIntegratedNoticeSectionXml(params: {
  config: BusConfig;
  sessions: RouteSessionState[];
  notice: ParentNoticeAndManual;
  citations: PlaceCitation[];
}): { sectionXml: string; previewText: string } {
  const { config, sessions, notice, citations } = params;
  const blocks: string[] = [];
  const title = `${config.schoolName} 등·하교 통학차량 통합 운행 시간표 및 안전 이용 안내`;

  blocks.push(buildParagraph('가 정 통 신 문 (전 차수 통합본)', { paraPrIDRef: 1, charPrIDRef: 2 }));
  blocks.push(buildParagraph(title, { paraPrIDRef: 1, charPrIDRef: 1 }));
  blocks.push(
    buildParagraph(
      `발신: ${config.schoolName}장 | 포함 차수: ${sessions.map((s) => `${s.label}(${s.daysLabel})`).join(' · ')} | 비상연락처: ${config.emergencyContact || '학교 행정실'}`,
      { paraPrIDRef: 2, charPrIDRef: 5 }
    )
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph(notice.schoolGreeting, { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  sessions.forEach((sess, sIdx) => {
    const plan = sess.candidatePlans[sess.activePlanIndex] ?? sess.candidatePlans[0];
    if (!plan) return;
    const isDismissal = sess.direction === 'from_school';

    blocks.push(
      buildParagraph(
        `${sIdx + 1}. [${sess.label} · ${sess.daysLabel}] ${
          isDismissal ? `학교 출발 ${sess.anchorTime}` : `학교 도착 ${sess.anchorTime}`
        } 기준 호차별 시간표`,
        { paraPrIDRef: 0, charPrIDRef: 2 }
      )
    );

    const rows: TableCellSpec[][] = [
      [
        { text: '호차', isHeader: true, align: 'center' },
        { text: '순번', isHeader: true, align: 'center' },
        { text: '정류장명', isHeader: true, align: 'center' },
        { text: isDismissal ? '하차 예정' : '탑승 시각', isHeader: true, align: 'center' },
        { text: '승·하차 위치 안내', isHeader: true, align: 'center' },
      ],
    ];

    plan.buses.forEach((bus) => {
      if (bus.stops.length === 0) return;
      if (isDismissal) {
        rows.push([
          { text: bus.busLabel, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
          { text: '출발', align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
          { text: `${config.schoolName} 출발`, align: 'left', borderFillIDRef: 4, charPrIDRef: 3 },
          { text: bus.firstBoardingTime, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
          {
            text: `최종 정류장 ${bus.schoolArrivalTime} 하차 예정`,
            align: 'left',
            borderFillIDRef: 4,
          },
        ]);
      }

      bus.stops.forEach((st, idx) => {
        rows.push([
          { text: bus.busLabel, align: 'center', charPrIDRef: 3 },
          { text: String(idx + 1), align: 'center' },
          { text: st.stopName, align: 'left' },
          { text: st.boardingTime, align: 'center', charPrIDRef: 3 },
          { text: st.boardingNote || st.areaHint || '-', align: 'left' },
        ]);
      });

      if (!isDismissal) {
        rows.push([
          { text: bus.busLabel, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
          { text: '도착', align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
          { text: `${config.schoolName} 도착`, align: 'left', borderFillIDRef: 4, charPrIDRef: 3 },
          { text: bus.schoolArrivalTime, align: 'center', borderFillIDRef: 4, charPrIDRef: 3 },
          {
            text: `첫 정류장 ${bus.firstBoardingTime} 출발 (총 ${bus.totalRideMinutes}분)`,
            align: 'left',
            borderFillIDRef: 4,
          },
        ]);
      }
    });

    blocks.push(
      buildTable({
        colWidths: [13, 8, 27, 13, 39],
        rows,
        tableId: 6000 + sIdx,
      })
    );
    blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));
  });

  blocks.push(
    buildParagraph('■ 통학차량 승·하차 안전 수칙 및 비상 연락 절차', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );
  notice.parentSafetyRules.forEach((rule, idx) => {
    blocks.push(buildParagraph(`${idx + 1}. ${rule}`, { paraPrIDRef: 0, charPrIDRef: 0 }));
  });
  blocks.push(buildParagraph(notice.emergencyProtocol, { paraPrIDRef: 0, charPrIDRef: 0 }));
  blocks.push(buildParagraph(notice.closingNote, { paraPrIDRef: 1, charPrIDRef: 2 }));

  if (citations.length > 0) {
    blocks.push(
      buildParagraph(
        `※ 정류장 위치 참고 출처: Google Maps (${citations.map((c) => c.name).join(', ')})`,
        { paraPrIDRef: 0, charPrIDRef: 5 }
      )
    );
  }

  return {
    sectionXml: wrapSectionDocument(blocks.join('\n')),
    previewText: title,
  };
}
