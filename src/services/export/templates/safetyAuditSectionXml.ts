import type {
  BusConfig,
  BusRoutePlan,
  StopInput,
} from '../../../types/busRoute';
import { buildParagraph, buildTable, wrapSectionDocument, type TableCellSpec } from './xmlUtils';

/**
 * 5_어린이통학버스_안전점검표.hwpx (법정 어린이 통학버스 안전점검 및 운행신고 기초자료)
 */
export function buildSafetyAuditSectionXml(params: {
  config: BusConfig;
  plan: BusRoutePlan;
  stops: StopInput[];
  sessionLabel?: string;
}): { sectionXml: string; previewText: string } {
  const { config, plan, stops, sessionLabel = '등교' } = params;
  const blocks: string[] = [];
  const title = `${config.schoolName} 어린이 통학버스 노선·정류장 및 차량 안전점검표`;

  blocks.push(buildParagraph(title, { paraPrIDRef: 1, charPrIDRef: 1 }));
  blocks.push(
    buildParagraph(
      `점검 일자: 202__년 __월 __일  |  기준 차수: ${sessionLabel}  |  점검자(담당교사/행정실): ____________ (인)  |  확인자(학교장): ____________ (인)`,
      { paraPrIDRef: 1, charPrIDRef: 5 }
    )
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 1. 차량·운전자·동승보호자 안전관리 현황
  blocks.push(
    buildParagraph('1. 통학차량 · 운전원 · 동승 안전도우미 안전관리 점검표', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );

  const fleetRows: TableCellSpec[][] = [
    [
      { text: '호차', isHeader: true, align: 'center' },
      { text: '차량번호', isHeader: true, align: 'center' },
      { text: '규격/실정원', isHeader: true, align: 'center' },
      { text: '운전원', isHeader: true, align: 'center' },
      { text: '동승보호자', isHeader: true, align: 'center' },
      { text: '안전교육 이수일', isHeader: true, align: 'center' },
      { text: '하차확인장치/보험', isHeader: true, align: 'center' },
    ],
    ...plan.buses.map((bus): TableCellSpec[] => [
      { text: `${bus.busLabel}\n(${bus.tripRound}회전)`, align: 'center', charPrIDRef: 3 },
      { text: bus.plateNumber || '(미기입)', align: 'center' },
      { text: `${bus.seatCapacity}인승\n(실 ${bus.effectiveCapacity}석)`, align: 'center' },
      { text: bus.driverName || '(미기입)', align: 'center' },
      { text: bus.escortName || '(미기입)', align: 'center' },
      { text: bus.safetyEducationDate || '202__-__-__', align: 'center' },
      { text: '정상 □  보완 □', align: 'center' },
    ]),
  ];

  blocks.push(
    buildTable({
      colWidths: [12, 15, 14, 13, 13, 16, 17],
      rows: fleetRows,
      tableId: 5001,
    })
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  // 2. 정류장별 승·하차 구역 안전점검표
  blocks.push(
    buildParagraph('2. 정류장별 승·하차 안전 구역 현장 점검표', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );

  const stopRows: TableCellSpec[][] = [
    [
      { text: '순번', isHeader: true, align: 'center' },
      { text: '정류장명 (위치)', isHeader: true, align: 'center' },
      { text: '보호구역 표지', isHeader: true, align: 'center' },
      { text: '횡단보도 이격', isHeader: true, align: 'center' },
      { text: '불법주정차 없음', isHeader: true, align: 'center' },
      { text: '대기공간 확보', isHeader: true, align: 'center' },
      { text: '안전 조치·특이사항', isHeader: true, align: 'center' },
    ],
    ...stops.map((s, idx): TableCellSpec[] => {
      const a = s.safetyAudit;
      return [
        { text: String(idx + 1), align: 'center' },
        { text: `${s.name}\n(${s.areaHint})`, align: 'left' },
        { text: a ? (a.schoolZoneSign ? '■ 양호' : '□ 보완') : '□ 양호', align: 'center' },
        { text: a ? (a.crosswalkClearance ? '■ 양호' : '□ 보완') : '□ 양호', align: 'center' },
        { text: a ? (a.noIllegalParking ? '■ 양호' : '□ 보완') : '□ 양호', align: 'center' },
        { text: a ? (a.waitingSpaceSafe ? '■ 양호' : '□ 보완') : '□ 양호', align: 'center' },
        { text: a?.auditMemo || s.boardingNote || '-', align: 'left' },
      ];
    }),
  ];

  blocks.push(
    buildTable({
      colWidths: [6, 24, 11, 11, 12, 11, 25],
      rows: stopRows,
      tableId: 5002,
    })
  );
  blocks.push(buildParagraph('', { paraPrIDRef: 0, charPrIDRef: 0 }));

  blocks.push(
    buildParagraph('3. 기상특보(폭우·폭설·결빙) 시 비상 단축·우회 운행 체크사항', {
      paraPrIDRef: 0,
      charPrIDRef: 2,
    })
  );
  blocks.push(
    buildParagraph(
      '□ 기상특보 발효 시 혼잡 계수 1.4x 비상 시간표 가동 및 학부모 긴급 문자(알림장) 사전 발송',
      { paraPrIDRef: 0, charPrIDRef: 4 }
    )
  );
  blocks.push(
    buildParagraph(
      '□ 경사로·결빙 우려 정류장은 지정 우회 안전 정류장으로 임시 통합 운영',
      { paraPrIDRef: 0, charPrIDRef: 4 }
    )
  );
  blocks.push(
    buildParagraph(
      `※ 비상 연락 본부: ${config.emergencyContact || '학교 행정실'} (도로교통법 제52조·제53조 어린이 통학버스 안전관리 기준)`,
      { paraPrIDRef: 0, charPrIDRef: 5 }
    )
  );

  return {
    sectionXml: wrapSectionDocument(blocks.join('\n')),
    previewText: title,
  };
}
