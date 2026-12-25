import type { BusConfig, BusRoutePlan, PlaceCitation } from '../../../types/busRoute';
import { buildParagraph, buildTable, wrapSectionDocument, type TableCellSpec } from './xmlUtils';

export function buildTimetableSectionXml(params: {
  config: BusConfig;
  plan: BusRoutePlan;
  citations: PlaceCitation[];
}): { sectionXml: string; previewText: string } {
  const { config, plan, citations } = params;
  const blocks: string[] = [];
  const previewLines: string[] = [];

  const title = `${config.schoolName} 통학·배차 호차별 운행 시간표`;
  previewLines.push(title);

  blocks.push(buildParagraph(title, { paraPrIDRef: 1, charPrIDRef: 1 }));
  blocks.push(
    buildParagraph(
      `기준 배차안: ${plan.planName} | 목표 도착 시각: ${config.targetArrivalTime} | 차량: ${plan.buses.length}대 (${config.seatCapacity}인승 · 안전도우미 ${config.escortSeats}석 제외 실정원 ${plan.effectiveCapacityPerBus}석) | 혼잡 계수: ${config.trafficFactor.toFixed(1)}x`,
      { paraPrIDRef: 1, charPrIDRef: 5 }
    )
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 총괄 요약 표
  const summaryRows: TableCellSpec[][] = [
    [
      { text: '호차', isHeader: true, align: 'center' },
      { text: '경유 정류장 수', isHeader: true, align: 'center' },
      { text: '탑승 인원 / 실정원', isHeader: true, align: 'center' },
      { text: '잔여 좌석', isHeader: true, align: 'center' },
      { text: '첫 정류장 탑승', isHeader: true, align: 'center' },
      { text: '학교 도착', isHeader: true, align: 'center' },
      { text: '최장 탑승 시간', isHeader: true, align: 'center' },
    ],
    ...plan.buses.map((bus): TableCellSpec[] => [
      { text: bus.busLabel, align: 'center', charPrIDRef: 3 },
      { text: `${bus.stops.length}곳`, align: 'center' },
      {
        text: `${bus.totalRiders}명 / ${bus.effectiveCapacity}석`,
        align: 'center',
        charPrIDRef: bus.isOverCapacity ? 6 : 4,
        borderFillIDRef: bus.isOverCapacity ? 5 : 3,
      },
      {
        text: bus.isOverCapacity ? `초과 ${bus.overflowCount}명` : `${bus.remainingSeats}석`,
        align: 'center',
        charPrIDRef: bus.isOverCapacity ? 6 : 4,
      },
      { text: bus.firstBoardingTime, align: 'center' },
      { text: bus.schoolArrivalTime, align: 'center' },
      {
        text: `${bus.totalRideMinutes}분${bus.longRideWarning ? ' (주의)' : ''}`,
        align: 'center',
        charPrIDRef: bus.longRideWarning ? 6 : 4,
      },
    ]),
  ];

  blocks.push(buildParagraph('1. 호차별 배차 총괄표', { paraPrIDRef: 0, charPrIDRef: 2 }));
  blocks.push(
    buildTable({
      colWidths: [10, 12, 18, 12, 16, 14, 18],
      rows: summaryRows,
      tableId: 1001,
    })
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 호차별 상세 운행표
  blocks.push(buildParagraph('2. 호차별 정류장 탑승 시간표', { paraPrIDRef: 0, charPrIDRef: 2 }));

  plan.buses.forEach((bus, idx) => {
    const busHeader = `${bus.busLabel} (${bus.totalRiders}명 탑승 / 실정원 ${bus.effectiveCapacity}석 · 잔여 ${bus.remainingSeats}석 · 첫 탑승 ${bus.firstBoardingTime} → ${config.schoolName} ${bus.schoolArrivalTime} 도착)`;
    previewLines.push(busHeader);
    blocks.push(buildParagraph(busHeader, { paraPrIDRef: 0, charPrIDRef: 2 }));

    const rows: TableCellSpec[][] = [
      [
        { text: '순번', isHeader: true, align: 'center' },
        { text: '정류장명 (위치 참고)', isHeader: true, align: 'center' },
        { text: '탑승 시각', isHeader: true, align: 'center' },
        { text: '출발 시각', isHeader: true, align: 'center' },
        { text: '구간 소요', isHeader: true, align: 'center' },
        { text: '탑승 인원', isHeader: true, align: 'center' },
        { text: '승하차 안전 비고', isHeader: true, align: 'center' },
      ],
      ...bus.stops.map((s, sIdx): TableCellSpec[] => [
        { text: String(sIdx + 1), align: 'center' },
        { text: s.areaHint ? `${s.stopName}\n(${s.areaHint})` : s.stopName, align: 'left' },
        { text: s.boardingTime, align: 'center', charPrIDRef: 3 },
        { text: s.departureTime, align: 'center' },
        { text: `${s.adjustedLegMinutes}분`, align: 'center' },
        { text: `${s.riderCount}명`, align: 'center' },
        { text: s.boardingNote || '-', align: 'left' },
      ]),
      [
        { text: '도착', isHeader: true, align: 'center' },
        { text: `${config.schoolName} (최종 도착)`, align: 'left', charPrIDRef: 3 },
        { text: bus.schoolArrivalTime, align: 'center', charPrIDRef: 3 },
        { text: '-', align: 'center' },
        { text: `총 ${bus.totalRideMinutes}분`, align: 'center' },
        { text: `합계 ${bus.totalRiders}명`, align: 'center', charPrIDRef: 3 },
        {
          text: bus.warningFlags.length > 0 ? bus.warningFlags.join(' / ') : '정상 배차',
          align: 'left',
          charPrIDRef: bus.warningFlags.length > 0 ? 6 : 4,
        },
      ],
    ];

    blocks.push(
      buildTable({
        colWidths: [7, 25, 11, 11, 10, 10, 26],
        rows,
        tableId: 1100 + idx,
      })
    );
    blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));
  });

  // Google Maps 출처 귀속 안내
  blocks.push(
    buildParagraph('※ 구간 이동 시간 참고 출처: Google Maps', {
      paraPrIDRef: 0,
      charPrIDRef: 5,
    })
  );
  if (citations.length > 0) {
    citations.forEach((c) => {
      blocks.push(
        buildParagraph(`- ${c.name}: ${c.url}`, { paraPrIDRef: 0, charPrIDRef: 5 })
      );
    });
  }

  return {
    sectionXml: wrapSectionDocument(blocks.join('\n')),
    previewText: previewLines.join('\n'),
  };
}
