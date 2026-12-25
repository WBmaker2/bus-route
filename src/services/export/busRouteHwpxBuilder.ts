import JSZip from 'jszip';
import type {
  BusConfig,
  BusRoutePlan,
  LocalRiderMap,
  ParentNoticeAndManual,
  PlaceCitation,
} from '../../types/busRoute';
import { buildContainerXml, buildManifestXml, buildVersionXml } from './templates/containerXml';
import { buildContentHpf, buildSettingsXml } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';
import { buildTimetableSectionXml } from './templates/timetableSectionXml';
import { buildNoticeSectionXml } from './templates/noticeSectionXml';
import { buildChecklistSectionXml } from './templates/checklistSectionXml';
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

export interface BusRouteExportBundle {
  timetableBytes: Uint8Array;
  noticeBytes: Uint8Array;
  checklistBytes: Uint8Array;
  csvText: string;
  bundleZipBytes: Uint8Array;
}

/**
 * 3종 .hwpx 문서 + 로컬 실명 재결합 CSV를 하나의 ZIP 패키지로 생성
 */
export async function buildBusRouteBundleZip(
  input: HwpxExportInput
): Promise<BusRouteExportBundle> {
  const [timetableBytes, noticeBytes, checklistBytes] = await Promise.all([
    buildTimetableHwpx(input),
    buildNoticeHwpx(input),
    buildChecklistHwpx(input),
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
  bundle.file('4_호차별_탑승명단.csv', `\uFEFF${csvText}`, { compression: 'DEFLATE' });

  const bundleZipBytes = await bundle.generateAsync({ type: 'uint8array' });

  return {
    timetableBytes,
    noticeBytes,
    checklistBytes,
    csvText,
    bundleZipBytes,
  };
}

/**
 * 브라우저 파일 다운로드 트리거 헬퍼
 */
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
