import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, QrCode, ShieldCheck, X } from 'lucide-react';
import {
  buildAnonymousSharePayload,
  buildAnonymousShareUrl,
} from '../services/share/anonymousRouteShare';
import type {
  BusConfig,
  BusRoutePlan,
  ParentNoticeAndManual,
  PlaceCitation,
  RouteSessionState,
} from '../types/busRoute';

interface ParentQrShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: BusConfig;
  session: RouteSessionState;
  plan: BusRoutePlan;
  notice: ParentNoticeAndManual;
  citations: PlaceCitation[];
}

export function ParentQrShareModal({
  isOpen,
  onClose,
  config,
  session,
  plan,
  notice,
  citations,
}: ParentQrShareModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => {
    const payload = buildAnonymousSharePayload({
      config,
      session,
      plan,
      notice,
      citations,
    });
    return buildAnonymousShareUrl(payload);
  }, [config, session, plan, notice, citations]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const QRCode = await import('qrcode');
        const svg = await QRCode.toString(shareUrl, {
          type: 'svg',
          width: 220,
          margin: 1,
          errorCorrectionLevel: 'L',
        });
        if (!cancelled) setQrSvg(svg);
      } catch {
        if (!cancelled) setQrSvg('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="bus-modal"
      aria-labelledby={titleId}
      data-testid="parent-qr-share-modal"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-900 px-6 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h1 id={titleId} className="text-base font-bold">
                학부모용 익명 노선 안내 QR · 공유 링크 ({session.label})
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              별도 서버·로그인 없이 스마트폰으로 바로 열 수 있는 학부모 읽기 전용 시간표 링크를 생성합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="모달 닫기"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-6 text-xs">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              <strong>Zero-PII 검증 완료:</strong> QR 링크에는 오직 학교명·호차·정류장명·시각·안전수칙만 포함되며 학생 실명·연락처·차량번호·기사/도우미 성명은 절대 포함되지 않습니다.
            </span>
          </div>

          <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:flex-row">
            <div
              className="flex h-[228px] w-[228px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
              data-testid="parent-qr-svg-container"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {config.schoolName} [{session.label} · {session.daysLabel}]
                </h2>
                <p className="mt-0.5 text-slate-500">
                  가정통신문에 이 QR 이미지를 캡처해 넣거나, 아래 링크를 학교 알림장(하이클래스·e알리미)에 붙여넣어 학부모님께 안내하세요.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] break-all text-slate-600 max-h-24 overflow-y-auto">
                {shareUrl}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  data-testid="copy-share-url-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-bold text-white hover:bg-slate-800"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? '링크 복사됨!' : '공유 링크 복사'}</span>
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="preview-parent-view-link"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 font-bold text-blue-800 hover:bg-blue-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>학부모 모바일 화면 미리보기</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            닫기
          </button>
        </div>
      </div>
    </dialog>
  );
}
