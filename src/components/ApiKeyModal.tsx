import { useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { GEMINI_MODEL } from '../services/gemini/geminiClient';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: string;
  doNotSaveApiKey: boolean;
  testResult: {
    status: 'idle' | 'testing' | 'ok' | 'error';
    message?: string;
  };
  onChangeApiKey: (key: string) => void;
  onToggleDoNotSave: (doNotSave: boolean) => void;
  onRunTest: () => void;
  onClearKey: () => void;
}

export const GEMINI_API_KEY_CREATE_URL = 'https://aistudio.google.com/apikey';

export function ApiKeyModal({
  isOpen,
  onClose,
  apiKey,
  doNotSaveApiKey,
  testResult,
  onChangeApiKey,
  onToggleDoNotSave,
  onRunTest,
  onClearKey,
}: ApiKeyModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const inputId = useId();
  const checkboxId = useId();
  const [showPlainKey, setShowPlainKey] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Backdrop click light-dismiss + Esc cancel handling (Modern Web Guidance)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) onClose();
      pressedOutside = false;
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
      dialog.removeEventListener('cancel', onCancel);
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="bus-modal !max-w-[560px]"
      aria-labelledby={titleId}
      data-testid="api-key-modal"
    >
      <form onSubmit={handleSubmit} className="flex max-h-[88dvh] flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-900 px-6 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h1 id={titleId} className="text-base font-bold">
                Gemini API 키 설정 및 연결 테스트
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Google AI Studio 무료 API 키(BYOK)를 연결하면 Google Maps Grounding·Python 균형 배차·AI 가정통신문(<code>{GEMINI_MODEL}</code>)을 사용할 수 있습니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="모달 닫기"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto p-6 text-xs">
          {/* API 키 발급 링크 카드 */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-blue-950">아직 Gemini API 키가 없으신가요?</p>
                <p className="mt-0.5 text-[11px] text-blue-800">
                  Google 계정으로 로그인 후 <strong>Create API key</strong> 버튼을 눌러 무료 키를 발급받을 수 있습니다.
                </p>
              </div>
              <a
                href={GEMINI_API_KEY_CREATE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="api-key-create-link"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-700"
              >
                <span>API 키 발급받기</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* API 키 입력 + 보기/숨기기 + 연결 테스트 */}
          <div className="space-y-2">
            <label htmlFor={inputId} className="block font-bold text-slate-800">
              Google AI Studio API Key
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  id={inputId}
                  type={showPlainKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => onChangeApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  data-testid="api-key-modal-input"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-10 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPlainKey((v) => !v)}
                  aria-label={showPlainKey ? 'API 키 숨기기' : 'API 키 보기'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPlainKey ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <button
                type="button"
                disabled={testResult.status === 'testing' || !apiKey.trim()}
                onClick={onRunTest}
                data-testid="api-key-test-btn"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 font-bold text-white transition hover:bg-slate-800 disabled:opacity-45"
              >
                {testResult.status === 'testing' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                )}
                <span>{testResult.status === 'testing' ? '테스트 중...' : '연결 테스트'}</span>
              </button>
            </div>

            {/* 테스트 결과 피드백 */}
            {testResult.message && (
              <div
                data-testid="api-key-test-result"
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  testResult.status === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : testResult.status === 'testing'
                      ? 'border-blue-200 bg-blue-50 text-blue-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {testResult.status === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : testResult.status === 'error' ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                ) : (
                  <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-blue-600" aria-hidden="true" />
                )}
                <span className="break-all">{testResult.message}</span>
              </div>
            )}
          </div>

          {/* 공용 PC 보안 체크박스 */}
          <div
            className={`rounded-xl border p-3.5 transition ${
              doNotSaveApiKey
                ? 'border-amber-300 bg-amber-50/80'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <label
              htmlFor={checkboxId}
              className="flex cursor-pointer items-start gap-2.5"
            >
              <input
                id={checkboxId}
                type="checkbox"
                checked={doNotSaveApiKey}
                onChange={(e) => onToggleDoNotSave(e.target.checked)}
                data-testid="shared-pc-no-save-checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-amber-600"
              />
              <div>
                <span className="flex items-center gap-1.5 font-bold text-slate-900">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  공용 PC 사용 중 — 브라우저에 API 키를 저장하지 않음
                </span>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  {doNotSaveApiKey
                    ? '현재 키는 브라우저 저장소(localStorage)에 기록되지 않으며, 기존에 저장된 키도 즉시 삭제되었습니다. 탭을 닫으면 키가 완전히 사라집니다.'
                    : '체크하면 교무실·행정실 공용 PC에서도 키가 남지 않도록 메모리에만 임시 보관합니다.'}
                </p>
              </div>
            </label>
          </div>

          {/* Zero-PII 개인정보 보호 고지 */}
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] text-emerald-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              <strong>Zero-PII 원칙:</strong> API 호출에는 정류장명과 익명 인원수만 전송됩니다. 학생 실명·보호자 연락처·차량번호·운전원/동승자 성명은 외부로 전송되지 않으며, 키가 없어도 로컬 배차·HWPX 5종 출력·현장 출석 체크를 모두 이용할 수 있습니다.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
          {apiKey ? (
            <button
              type="button"
              onClick={onClearKey}
              data-testid="api-key-clear-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>키 지우기</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">키 미입력 상태 (로컬 모드 사용 가능)</span>
          )}

          <button
            type="submit"
            data-testid="api-key-modal-close-btn"
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            적용 및 닫기
          </button>
        </div>
      </form>
    </dialog>
  );
}
