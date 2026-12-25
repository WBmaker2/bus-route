import JSZip from 'jszip';
import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
  ParentNoticeAndManual,
  PlaceCitation,
  RouteSessionState,
  StopInput,
} from '../../types/busRoute';
import { buildContainerXml, buildManifestXml, buildVersionXml } from './templates/containerXml';
import { buildContentHpf, buildSettingsXml } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';
import { buildTimetableSectionXml } from './templates/timetableSectionXml';
import { buildNoticeSectionXml } from './templates/noticeSectionXml';
import { buildChecklistSectionXml } from './templates/checklistSectionXml';
import { buildSeatMapSectionXml } from './templates/seatMapSectionXml';
import { buildSafetyAuditSectionXml } from './templates/safetyAuditSectionXml';
import { buildIntegratedNoticeSectionXml } from './templates/integratedNoticeSectionXml';
import { buildRiderCsvString } from './riderCsvExporter';

export const HWPX_MIMETYPE = 'application/hwp+zip';

/**
 * 표준 OWPML(KS X 6101) .hwpx 아카이브 조립
 * - mimetype 엔트리를 최우선·무압축(STORE)으로 배치
 */
async function packHwpxPackage(params: {
  title: string;
  sectionXml: string;
  previewText: string;
}): Promise<Uint8Array> {
  const { title, sectionXml, previewText } = params;
  const zip = new JSZip();

  // 1. 반드시 최우선으로 무압축 STORE 배치
  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });

  // 2. OCF / OWPML 표준 메타데이터 및 본문 XML
  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('settings.xml', buildSettingsXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file('Contents/content.hpf', buildContentHpf(title), { compression: 'DEFLATE' });
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', sectionXml, { compression: 'DEFLATE' });
  zip.file('Preview/PrvText.txt', previewText, { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: HWPX_MIMETYPE,
  });
}

export interface HwpxExportInput {
  config: BusConfig;
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  localRiderMap: LocalRiderMap;
  citations: PlaceCitation[];
  sessionLabel?: string;
  stops?: StopInput[];
}

export async function buildTimetableHwpx(input: HwpxExportInput): Promise<Uint8Array> {
  const { sectionXml, previewText } = buildTimetableSectionXml({
    config: input.config,
    plan: input.plan,
    citations: input.citations,
    sessionLabel: input.sessionLabel,
  });
  return packHwpxPackage({
    title: `${input.config.schoolName} [${input.sessionLabel || '등교'}] 호차별 운행 시간표`,
    sectionXml,
    previewText,
  });
}

export async function buildNoticeHwpx(input: HwpxExportInput): Promise<Uint8Array> {
  const { sectionXml, previewText } = buildNoticeSectionXml({
    config: input.config,
    plan: input.plan,
    notice: input.notice,
    citations: input.citations,
    sessionLabel: input.sessionLabel,
  });
  return packHwpxPackage({
    title: input.notice.documentTitle,
    sectionXml,
    previewText,
  });
}

export async function buildChecklistHwpx(input: HwpxExportInput): Promise<Uint8Array> {
  const { sectionXml, previewText } = buildChecklistSectionXml({
    config: input.config,
    plan: input.plan,
    localRiderMap: input.localRiderMap,
    notice: input.notice,
    sessionLabel: input.sessionLabel,
  });
  return packHwpxPackage({
    title: `${input.config.schoolName} [${input.sessionLabel || '등교'}] 동승 안전도우미 탑승 체크리스트`,
    sectionXml,
    previewText,
  });
}

export async function buildSeatMapHwpx(input: HwpxExportInput): Promise<Uint8Array> {
  const { sectionXml, previewText } = buildSeatMapSectionXml({
    config: input.config,
    plan: input.plan,
    localRiderMap: input.localRiderMap,
    sessionLabel: input.sessionLabel,
  });
  return packHwpxPackage({
    title: `${input.config.schoolName} [${input.sessionLabel || '등교'}] 호차별 좌석 배치도`,
    sectionXml,
    previewText,
  });
}

export async function buildSafetyAuditHwpx(input: HwpxExportInput): Promise<Uint8Array> {
  const fallbackStops: StopInput[] =
    input.stops ??
    input.plan.buses.flatMap((b) =>
      b.stops.map((s) => ({
        id: s.stopId,
        name: s.stopName,
        nameEn: s.stopName,
        areaHint: s.areaHint,
        areaHintEn: s.areaHint,
        riderCount: s.riderCount,
        estimatedMinutesToSchool: s.rideMinutesToSchool,
        legMinutesFromPrev: s.baseLegMinutes,
        boardingNote: s.boardingNote,
      }))
    );

  const { sectionXml, previewText } = buildSafetyAuditSectionXml({
    config: input.config,
    plan: input.plan,
    stops: fallbackStops,
    sessionLabel: input.sessionLabel,
  });
  return packHwpxPackage({
    title: `${input.config.schoolName} 어린이 통학버스 안전점검표`,
    sectionXml,
    previewText,
  });
}

export async function buildIntegratedNoticeHwpx(params: {
  config: BusConfig;
  sessions: RouteSessionState[];
  notice: ParentNoticeAndManual;
  citations: PlaceCitation[];
}): Promise<Uint8Array> {
  const { sectionXml, previewText } = buildIntegratedNoticeSectionXml(params);
  return packHwpxPackage({
    title: `${params.config.schoolName} 등·하교 통학차량 통합 가정통신문`,
    sectionXml,
    previewText,
  });
}

export interface BusRouteExportBundle {
  timetableBytes: Uint8Array;
  noticeBytes: Uint8Array;
  checklistBytes: Uint8Array;
  seatMapBytes: Uint8Array;
  safetyAuditBytes: Uint8Array;
  csvText: string;
  bundleZipBytes: Uint8Array;
}

/**
 * 단일 차수 5종 .hwpx 문서 + 로컬 실명 재결합 CSV 일괄 ZIP 생성
 */
export async function buildBusRouteBundleZip(
  input: HwpxExportInput
): Promise<BusRouteExportBundle> {
  const [timetableBytes, noticeBytes, checklistBytes, seatMapBytes, safetyAuditBytes] =
    await Promise.all([
      buildTimetableHwpx(input),
      buildNoticeHwpx(input),
      buildChecklistHwpx(input),
      buildSeatMapHwpx(input),
      buildSafetyAuditHwpx(input),
    ]);

  const csvText = buildRiderCsvString({
    config: input.config,
    plan: input.plan,
    localRiderMap: input.localRiderMap,
  });

  const bundle = new JSZip();
  bundle.file('1_호차별_운행시간표.hwpx', timetableBytes, { compression: 'STORE' });
  bundle.file('2_통학버스_가정통신문.hwpx', noticeBytes, { compression: 'STORE' });
  bundle.file('3_동승안전도우미_탑승체크리스트.hwpx', checklistBytes, { compression: 'STORE' });
  bundle.file('4_호차별_좌석배치도.hwpx', seatMapBytes, { compression: 'STORE' });
  bundle.file('5_어린이통학버스_안전점검표.hwpx', safetyAuditBytes, { compression: 'STORE' });
  bundle.file('6_호차별_탑승명단.csv', `\uFEFF${csvText}`, { compression: 'DEFLATE' });

  const bundleZipBytes = await bundle.generateAsync({ type: 'uint8array' });

  return {
    timetableBytes,
    noticeBytes,
    checklistBytes,
    seatMapBytes,
    safetyAuditBytes,
    csvText,
    bundleZipBytes,
  };
}

/**
 * 전 차수(등교 + 하교 1차 + 하교 2차 + 커스텀 차수) 통합 가정통신문 + 차수별 폴더 정리 일괄 ZIP
 */
export async function buildIntegratedAllSessionsZip(params: {
  config: BusConfig;
  sessions: RouteSessionState[];
  notice: ParentNoticeAndManual;
  localRiderMap: LocalRiderMap;
  citations: PlaceCitation[];
}): Promise<Uint8Array> {
  const { config, sessions, notice, localRiderMap, citations } = params;
  const zip = new JSZip();

  // 루트에 전 차수 통합 가정통신문 1부 배치
  const integratedNoticeBytes = await buildIntegratedNoticeHwpx({
    config,
    sessions,
    notice,
    citations,
  });
  zip.file('0_전차수_통합_가정통신문.hwpx', integratedNoticeBytes, { compression: 'STORE' });

  // 각 차수별 폴더에 운행시간표 · 체크리스트 · 좌석배치도 · 안전점검표 · CSV 배치
  for (let i = 0; i < sessions.length; i++) {
    const sess = sessions[i];
    const plan = sess.candidatePlans[sess.activePlanIndex] ?? sess.candidatePlans[0];
    if (!plan) continue;

    const sessConfig: BusConfig = {
      ...config,
      direction: sess.direction,
      targetArrivalTime: sess.anchorTime,
    };
    const folderName = `${i + 1}_${sess.label.replace(/[\s/()]+/g, '_')}`;
    const folder = zip.folder(folderName);
    if (!folder) continue;

    const input: HwpxExportInput = {
      config: sessConfig,
      plan,
      notice,
      localRiderMap,
      citations,
      sessionLabel: `${sess.label} (${sess.daysLabel})`,
      stops: sess.stops,
    };

    const [tt, chk, seat, audit] = await Promise.all([
      buildTimetableHwpx(input),
      buildChecklistHwpx(input),
      buildSeatMapHwpx(input),
      buildSafetyAuditHwpx(input),
    ]);
    const csv = buildRiderCsvString({ config: sessConfig, plan, localRiderMap });

    folder.file('1_호차별_운행시간표.hwpx', tt, { compression: 'STORE' });
    folder.file('2_동승안전도우미_탑승체크리스트.hwpx', chk, { compression: 'STORE' });
    folder.file('3_호차별_좌석배치도.hwpx', seat, { compression: 'STORE' });
    folder.file('4_어린이통학버스_안전점검표.hwpx', audit, { compression: 'STORE' });
    folder.file('5_호차별_탑승명단.csv', `\uFEFF${csv}`, { compression: 'DEFLATE' });
  }

  return zip.generateAsync({ type: 'uint8array' });
}

export function triggerBrowserDownload(
  bytes: Uint8Array | string,
  filename: string,
  mimeType: string
): void {
  const blobPart: BlobPart =
    typeof bytes === 'string'
      ? bytes
      : new Uint8Array(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        );
  const blob = new Blob([blobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
