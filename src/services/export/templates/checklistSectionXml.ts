import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
  ParentNoticeAndManual,
} from '../../../types/busRoute';
import { buildParagraph, buildTable, wrapSectionDocument, type TableCellSpec } from './xmlUtils';

/**
 * 3_동승안전도우미_탑승체크리스트.hwpx 섹션 빌더
 * - 브라우저 로컬 LocalRiderMap 실명·연락처를 로컬에서만 재결합 (API 미전송)
 * - 호차당 1페이지(pageBreak="1")로 구성, 월/화/수/목/금 출석 체크 칸 + 비상연락망 표
 */
export function buildChecklistSectionXml(params: {
  config: BusConfig;
  plan: BusRoutePlan;
  localRiderMap: LocalRiderMap;
  notice: ParentNoticeAndManual;
}): { sectionXml: string; previewText: string } {
  const { config, plan, localRiderMap, notice } = params;
  const blocks: string[] = [];
  const previewLines: string[] = [];

  plan.buses.forEach((bus, busIdx) => {
    const isNewPage = busIdx > 0;
    const title = `[${bus.busLabel}] 동승 안전도우미 탑승 출석 체크리스트`;
    previewLines.push(title);

    blocks.push(
      buildParagraph(title, {
        paraPrIDRef: 1,
        charPrIDRef: 1,
        pageBreak: isNewPage,
      })
    );
    blocks.push(
      buildParagraph(
        `${config.schoolName} | 탑승 예정: ${bus.totalRiders}명 (실정원 ${bus.effectiveCapacity}석, 잔여 ${bus.remainingSeats}석) | 운행: ${bus.firstBoardingTime} ~ ${bus.schoolArrivalTime} | 학교 비상연락: ${config.emergencyContact || '학교 행정실'}`,
        { paraPrIDRef: 1, charPrIDRef: 5 }
      )
    );
    blocks.push(
      buildParagraph(
        '운행 주간: 202__년 __월 __일 ~ __월 __일  |  동승 안전도우미 성명: ____________ (인)  |  운전원: ____________',
        { paraPrIDRef: 0, charPrIDRef: 0 }
      )
    );

    const rows: TableCellSpec[][] = [
      [
        { text: '정류장 (시각)', isHeader: true, align: 'center' },
        { text: '학년/반', isHeader: true, align: 'center' },
        { text: '학생 성명', isHeader: true, align: 'center' },
        { text: '보호자 연락처', isHeader: true, align: 'center' },
        { text: '월', isHeader: true, align: 'center' },
        { text: '화', isHeader: true, align: 'center' },
        { text: '수', isHeader: true, align: 'center' },
        { text: '목', isHeader: true, align: 'center' },
        { text: '금', isHeader: true, align: 'center' },
        { text: '비고', isHeader: true, align: 'center' },
      ],
    ];

    bus.stops.forEach((stop) => {
      const registeredRiders = localRiderMap[stop.stopId] ?? [];
      const rowCountForStop = Math.max(registeredRiders.length, stop.riderCount);

      for (let i = 0; i < rowCountForStop; i++) {
        const rider = registeredRiders[i];
        rows.push([
          {
            text: i === 0 ? `${stop.stopName}\n(${stop.boardingTime})` : `〃 (${stop.boardingTime})`,
            align: 'left',
          },
          { text: rider?.gradeClass || '-', align: 'center' },
          {
            text: rider?.studentName || `(미등록 #${i + 1})`,
            align: 'center',
            charPrIDRef: rider ? 3 : 5,
          },
          { text: rider?.guardianPhone || '-', align: 'center' },
          { text: '□', align: 'center' },
          { text: '□', align: 'center' },
          { text: '□', align: 'center' },
          { text: '□', align: 'center' },
          { text: '□', align: 'center' },
          { text: rider?.memo || '', align: 'left' },
        ]);
      }
    });

    if (bus.stops.length === 0) {
      rows.push([
        { text: '배정 정류장 없음', align: 'center' },
        { text: '-', align: 'center' },
        { text: '-', align: 'center' },
        { text: '-', align: 'center' },
        { text: '□', align: 'center' },
        { text: '□', align: 'center' },
        { text: '□', align: 'center' },
        { text: '□', align: 'center' },
        { text: '□', align: 'center' },
        { text: '', align: 'left' },
      ]);
    }

    blocks.push(
      buildTable({
        colWidths: [22, 9, 12, 16, 5, 5, 5, 5, 5, 16],
        rows,
        tableId: 3000 + busIdx,
      })
    );

    blocks.push(
      buildParagraph('■ 동승 안전도우미 일일 필수 점검 사항', {
        paraPrIDRef: 0,
        charPrIDRef: 2,
      })
    );
    notice.escortChecklistGuide.forEach((item) => {
      blocks.push(buildParagraph(`□ ${item}`, { paraPrIDRef: 0, charPrIDRef: 4 }));
    });
    blocks.push(
      buildParagraph(
        `※ 비상 연락망: ${config.emergencyContact || '학교 행정실'} | 하차 후 차량 맨 뒷좌석 잔류 인원 확인 및 하차확인장치 작동 필수`,
        { paraPrIDRef: 0, charPrIDRef: 6 }
      )
    );
  });

  return {
    sectionXml: wrapSectionDocument(blocks.join('\n')),
    previewText: previewLines.join('\n'),
  };
}
