import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROUTE_PRESETS } from '../data/samplePresets';
import {
  buildDefaultParentNotice,
  runStage1MapsGrounding,
  runStage2CodeExecutionAllocation,
  runStage3ParentNotice,
  testGeminiApiKey,
} from '../services/gemini/busRoutePipeline';
import {
  buildDefaultSessionsFromCommute,
  buildMapsCacheKey,
  buildWorkspaceBackupJson,
  clearMapsSnapshots,
  deleteUserPreset,
  getCachedMapsSnapshot,
  listMapsSnapshots,
  listUserPresets,
  loadLocalRiderMap,
  loadSavedApiKey,
  loadWorkspaceDraftV2,
  parseWorkspaceBackupJson,
  saveApiKey,
  saveLocalRiderMap,
  saveUserPreset,
  saveWorkspaceDraftV2,
  type PersistedSessionDraft,
} from '../services/storage/busRouteDb';
import {
  generateLocalCandidatePlans,
  makeLegKey,
  moveStopBetweenBuses,
  recalculatePlan,
  resolveBusVehicles,
} from '../services/verifier/routeVerifier';
import { checkSiblingSplits } from '../services/verifier/seatAllocator';
import type {
  BusConfig,
  BusVehicleSpec,
  LocalRiderMap,
  LocalRiderRecord,
  MapsSnapshot,
  ParentNoticeAndManual,
  PipelineProgress,
  PlaceCitation,
  RouteSessionKey,
  RouteSessionState,
  SavedRoutePreset,
  ScheduleDirection,
  StopInput,
  WeatherAlertMode,
} from '../types/busRoute';

const INITIAL_PRESET = ROUTE_PRESETS[0];
const MAX_HISTORY = 30;

function hydrateSessionState(
  draft: PersistedSessionDraft,
  baseConfig: BusConfig
): RouteSessionState {
  const sessionConfig: BusConfig = {
    ...baseConfig,
    direction: draft.direction,
    targetArrivalTime: draft.anchorTime,
  };
  const candidatePlans = generateLocalCandidatePlans(
    draft.stops,
    sessionConfig,
    draft.legOverrides
  );
  return {
    ...draft,
    daysLabel: draft.daysLabel || '월~금',
    candidatePlans,
    activePlanIndex: 0,
  };
}

function hydrateAllSessions(
  drafts: Record<RouteSessionKey, PersistedSessionDraft>,
  baseConfig: BusConfig
): Record<RouteSessionKey, RouteSessionState> {
  const out: Record<RouteSessionKey, RouteSessionState> = {};
  for (const [k, d] of Object.entries(drafts)) {
    out[k] = hydrateSessionState(d, baseConfig);
  }
  return out;
}

function serializeSessions(
  sessions: Record<RouteSessionKey, RouteSessionState>
): Record<RouteSessionKey, PersistedSessionDraft> {
  const out: Record<RouteSessionKey, PersistedSessionDraft> = {};
  for (const [k, s] of Object.entries(sessions)) {
    out[k] = {
      key: s.key,
      label: s.label,
      daysLabel: s.daysLabel || '월~금',
      direction: s.direction,
      anchorTime: s.anchorTime,
      stops: s.stops,
      legOverrides: s.legOverrides,
    };
  }
  return out;
}

interface HistorySnapshot {
  config: BusConfig;
  sessions: Record<RouteSessionKey, RouteSessionState>;
  sessionOrder: RouteSessionKey[];
  activeSessionKey: RouteSessionKey;
}

export function useBusRoutePlanner() {
  const savedDraft = useMemo(() => loadWorkspaceDraftV2(), []);

  const initialConfig = useMemo<BusConfig>(() => {
    const base = savedDraft?.config ?? INITIAL_PRESET.config;
    return {
      ...base,
      weatherAlert: base.weatherAlert ?? 'normal',
      vehicles: resolveBusVehicles(base),
    };
  }, [savedDraft]);

  const initialSessionBundle = useMemo(() => {
    const drafts =
      savedDraft?.sessions ??
      buildDefaultSessionsFromCommute(initialConfig, INITIAL_PRESET.stops);
    const hydrated = hydrateAllSessions(drafts, initialConfig);
    const order =
      savedDraft?.sessionOrder?.filter((k) => Boolean(hydrated[k])) ??
      Object.keys(hydrated);
    return { hydrated, order };
  }, [savedDraft, initialConfig]);

  const [apiKey, setApiKeyState] = useState<string>(() => loadSavedApiKey());
  const [doNotSaveApiKey, setDoNotSaveApiKeyState] = useState<boolean>(false);
  const [apiKeyTestResult, setApiKeyTestResult] = useState<{
    status: 'idle' | 'testing' | 'ok' | 'error';
    message?: string;
  }>({ status: 'idle' });

  const [selectedPresetId, setSelectedPresetId] = useState<string>(INITIAL_PRESET.id);
  const [userPresets, setUserPresets] = useState<SavedRoutePreset[]>([]);

  const [config, setConfig] = useState<BusConfig>(initialConfig);
  const [sessions, setSessions] = useState<Record<RouteSessionKey, RouteSessionState>>(
    initialSessionBundle.hydrated
  );
  const [sessionOrder, setSessionOrder] = useState<RouteSessionKey[]>(
    initialSessionBundle.order
  );
  const [activeSessionKey, setActiveSessionKey] = useState<RouteSessionKey>(
    initialSessionBundle.order[0] ?? 'commute'
  );

  // Undo / Redo 히스토리 스택
  const [pastHistory, setPastHistory] = useState<HistorySnapshot[]>([]);
  const [futureHistory, setFutureHistory] = useState<HistorySnapshot[]>([]);

  const [mapsSnapshot, setMapsSnapshot] = useState<MapsSnapshot | null>(null);
  const [mapsFromCache, setMapsFromCache] = useState<boolean>(false);
  const [cachedSnapshotsCount, setCachedSnapshotsCount] = useState<number>(0);
  const [fallbackCitations, setFallbackCitations] = useState<PlaceCitation[]>(
    INITIAL_PRESET.sampleCitations
  );

  const [localRiderMap, setLocalRiderMap] = useState<LocalRiderMap>(
    INITIAL_PRESET.sampleLocalRiders
  );

  const activeSession = sessions[activeSessionKey] ?? sessions[sessionOrder[0]];

  const orderedSessions = useMemo(
    () => sessionOrder.map((k) => sessions[k]).filter(Boolean),
    [sessionOrder, sessions]
  );

  const effectiveConfig = useMemo<BusConfig>(
    () => ({
      ...config,
      direction: activeSession.direction,
      targetArrivalTime: activeSession.anchorTime,
      vehicles: resolveBusVehicles(config),
    }),
    [config, activeSession.direction, activeSession.anchorTime]
  );

  const activePlan =
    activeSession.candidatePlans[activeSession.activePlanIndex] ??
    activeSession.candidatePlans[0];

  const siblingSplitWarnings = useMemo(
    () => (activePlan ? checkSiblingSplits(activePlan, localRiderMap) : []),
    [activePlan, localRiderMap]
  );

  const [notice, setNotice] = useState<ParentNoticeAndManual>(() =>
    buildDefaultParentNotice(effectiveConfig, activePlan, activeSession.label)
  );
  const [isNoticeCustomEdited, setIsNoticeCustomEdited] = useState<boolean>(false);

  const [progress, setProgress] = useState<PipelineProgress>({
    stage1: 'idle',
    stage2: 'idle',
    stage3: 'idle',
    message:
      '등교·하교 차수 및 커스텀 노선이 준비되었습니다. 드래그 배차, QR 공유, 현장 출석 체크, 통합 HWPX 출력을 이용해 보세요.',
  });

  const stateRef = useRef({ config, sessions, sessionOrder, activeSessionKey });
  stateRef.current = { config, sessions, sessionOrder, activeSessionKey };

  const pushHistory = useCallback(() => {
    const snap: HistorySnapshot = {
      config: stateRef.current.config,
      sessions: stateRef.current.sessions,
      sessionOrder: stateRef.current.sessionOrder,
      activeSessionKey: stateRef.current.activeSessionKey,
    };
    setPastHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
    setFutureHistory([]);
  }, []);

  const undo = useCallback(() => {
    setPastHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const currentSnap: HistorySnapshot = {
        config: stateRef.current.config,
        sessions: stateRef.current.sessions,
        sessionOrder: stateRef.current.sessionOrder,
        activeSessionKey: stateRef.current.activeSessionKey,
      };
      setFutureHistory((f) => [currentSnap, ...f.slice(0, MAX_HISTORY - 1)]);
      setConfig(last.config);
      setSessions(last.sessions);
      setSessionOrder(last.sessionOrder);
      setActiveSessionKey(last.activeSessionKey);
      return prev.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFutureHistory((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      const currentSnap: HistorySnapshot = {
        config: stateRef.current.config,
        sessions: stateRef.current.sessions,
        sessionOrder: stateRef.current.sessionOrder,
        activeSessionKey: stateRef.current.activeSessionKey,
      };
      setPastHistory((p) => [...p.slice(-(MAX_HISTORY - 1)), currentSnap]);
      setConfig(next.config);
      setSessions(next.sessions);
      setSessionOrder(next.sessionOrder);
      setActiveSessionKey(next.activeSessionKey);
      return prev.slice(1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedRiders, presets, allSnapshots] = await Promise.all([
        loadLocalRiderMap('default'),
        listUserPresets(),
        listMapsSnapshots(),
      ]);
      if (cancelled) return;
      if (Object.keys(savedRiders).length > 0) {
        setLocalRiderMap(savedRiders);
      }
      setUserPresets(presets);
      setCachedSnapshotsCount(allSnapshots.length);

      const key = buildMapsCacheKey(effectiveConfig, activeSession.stops);
      const cached = await getCachedMapsSnapshot(key);
      if (!cancelled && cached) {
        setMapsSnapshot(cached);
        setMapsFromCache(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveWorkspaceDraftV2({
      config,
      sessions: serializeSessions(sessions),
      sessionOrder,
    });
  }, [config, sessions, sessionOrder]);

  useEffect(() => {
    setSessions((prev) => {
      const next: Record<RouteSessionKey, RouteSessionState> = {};
      for (const [k, sess] of Object.entries(prev)) {
        const sessConfig: BusConfig = {
          ...config,
          direction: sess.direction,
          targetArrivalTime: sess.anchorTime,
          vehicles: resolveBusVehicles(config),
        };
        next[k] = {
          ...sess,
          candidatePlans: sess.candidatePlans.map((plan) =>
            recalculatePlan({
              plan,
              allStops: sess.stops,
              config: sessConfig,
              legOverrides: sess.legOverrides,
            })
          ),
        };
      }
      return next;
    });
  }, [config]);

  useEffect(() => {
    if (!isNoticeCustomEdited && activePlan) {
      setNotice(buildDefaultParentNotice(effectiveConfig, activePlan, activeSession.label));
    }
  }, [effectiveConfig, activePlan, activeSession.label, isNoticeCustomEdited]);

  const setApiKey = useCallback(
    (key: string) => {
      setApiKeyState(key);
      if (doNotSaveApiKey) {
        saveApiKey('');
      } else {
        saveApiKey(key);
      }
      setApiKeyTestResult({ status: 'idle' });
    },
    [doNotSaveApiKey]
  );

  const setDoNotSaveApiKey = useCallback(
    (doNotSave: boolean) => {
      setDoNotSaveApiKeyState(doNotSave);
      if (doNotSave) {
        // 공용 PC 체크 즉시 브라우저 저장소에서 기존 API 키 완전 삭제
        saveApiKey('');
      } else {
        saveApiKey(apiKey);
      }
    },
    [apiKey]
  );

  const clearApiKey = useCallback(() => {
    setApiKeyState('');
    saveApiKey('');
    setApiKeyTestResult({ status: 'idle' });
  }, []);

  const runApiKeyTest = useCallback(async () => {
    if (!apiKey.trim()) {
      setApiKeyTestResult({ status: 'error', message: 'API 키를 먼저 입력해 주세요.' });
      return;
    }
    setApiKeyTestResult({ status: 'testing', message: '연결 테스트 중...' });
    const res = await testGeminiApiKey(apiKey);
    setApiKeyTestResult({ status: res.ok ? 'ok' : 'error', message: res.message });
  }, [apiKey]);

  const updateConfig = useCallback((patch: Partial<BusConfig>) => {
    if (patch.targetArrivalTime !== undefined) {
      const newTime = patch.targetArrivalTime;
      setSessions((prev) => {
        const currKey = stateRef.current.activeSessionKey;
        const curr = prev[currKey];
        if (!curr) return prev;
        const nextCfg: BusConfig = {
          ...stateRef.current.config,
          ...patch,
          direction: curr.direction,
          targetArrivalTime: newTime,
        };
        return {
          ...prev,
          [curr.key]: {
            ...curr,
            anchorTime: newTime,
            candidatePlans: curr.candidatePlans.map((plan) =>
              recalculatePlan({
                plan,
                allStops: curr.stops,
                config: nextCfg,
                legOverrides: curr.legOverrides,
              })
            ),
          },
        };
      });
    }

    setConfig((prev) => {
      const merged = { ...prev, ...patch };
      if (patch.busCount !== undefined) {
        merged.vehicles = resolveBusVehicles(merged);
      } else if (patch.seatCapacity !== undefined || patch.escortSeats !== undefined) {
        merged.vehicles = resolveBusVehicles(prev).map((v) => ({
          ...v,
          seatCapacity: patch.seatCapacity ?? v.seatCapacity,
          escortSeats: patch.escortSeats ?? v.escortSeats,
        }));
      }
      return merged;
    });
  }, []);

  const setWeatherAlert = useCallback((mode: WeatherAlertMode) => {
    pushHistory();
    const nextTrafficFactor = mode === 'heavy_snow' ? 1.4 : mode === 'rain' ? 1.2 : 1.0;
    const nextConfig: BusConfig = {
      ...stateRef.current.config,
      weatherAlert: mode,
      trafficFactor: nextTrafficFactor,
    };
    setConfig(nextConfig);
    setSessions((prev) => {
      const next: Record<RouteSessionKey, RouteSessionState> = {};
      for (const [k, sess] of Object.entries(prev)) {
        const sessCfg: BusConfig = {
          ...nextConfig,
          direction: sess.direction,
          targetArrivalTime: sess.anchorTime,
          vehicles: resolveBusVehicles(nextConfig),
        };
        next[k] = {
          ...sess,
          candidatePlans: sess.candidatePlans.map((plan) =>
            recalculatePlan({
              plan,
              allStops: sess.stops,
              config: sessCfg,
              legOverrides: sess.legOverrides,
            })
          ),
        };
      }
      return next;
    });
    const label =
      mode === 'heavy_snow'
        ? '폭설·결빙 비상 모드 (혼잡 1.4x · 승하차 +1분)'
        : mode === 'rain'
          ? '우천·호우 모드 (혼잡 1.2x)'
          : '정상 기상 모드 (혼잡 1.0x)';
    setProgress((p) => ({ ...p, message: `기상 시나리오 전환: ${label}`, error: undefined }));
  }, [pushHistory]);

  const updateVehicleSpec = useCallback(
    (busNumber: number, patch: Partial<BusVehicleSpec>) => {
      pushHistory();
      setConfig((prev) => {
        const currentVehicles = resolveBusVehicles(prev);
        const nextVehicles = currentVehicles.map((v) =>
          v.busNumber === busNumber ? { ...v, ...patch } : v
        );
        return { ...prev, vehicles: nextVehicles };
      });
    },
    [pushHistory]
  );

  const switchSession = useCallback((key: RouteSessionKey) => {
    setActiveSessionKey(key);
    setIsNoticeCustomEdited(false);
  }, []);

  /** 동적 커스텀 차수 추가 (예: 방과후 월·수·금 / 화·목 / 단축수업 등) */
  const addCustomSession = useCallback(
    (params: {
      label: string;
      daysLabel: string;
      direction: ScheduleDirection;
      anchorTime: string;
      cloneFromActive?: boolean;
    }) => {
      pushHistory();
      const key = `custom-${Date.now()}`;
      const baseStops =
        params.cloneFromActive !== false
          ? stateRef.current.sessions[stateRef.current.activeSessionKey]?.stops.map((s) => ({
              ...s,
            })) ?? []
          : [];
      const draft: PersistedSessionDraft = {
        key,
        label: params.label.trim() || '추가 차수',
        daysLabel: params.daysLabel.trim() || '월·수·금',
        direction: params.direction,
        anchorTime: params.anchorTime || (params.direction === 'from_school' ? '16:10' : '08:20'),
        stops: baseStops,
        legOverrides: {},
      };
      const hydrated = hydrateSessionState(draft, stateRef.current.config);
      setSessions((prev) => ({ ...prev, [key]: hydrated }));
      setSessionOrder((prev) => [...prev, key]);
      setActiveSessionKey(key);
      setIsNoticeCustomEdited(false);
      setProgress((p) => ({
        ...p,
        message: `새 운행 차수 "${draft.label} (${draft.daysLabel})"을(를) 추가했습니다.`,
        error: undefined,
      }));
    },
    [pushHistory]
  );

  const updateSessionMeta = useCallback(
    (key: RouteSessionKey, patch: Partial<Pick<RouteSessionState, 'label' | 'daysLabel'>>) => {
      setSessions((prev) => {
        const target = prev[key];
        if (!target) return prev;
        return { ...prev, [key]: { ...target, ...patch } };
      });
    },
    []
  );

  const removeCustomSession = useCallback(
    (key: RouteSessionKey) => {
      if (key === 'commute') return;
      pushHistory();
      setSessionOrder((prev) => {
        const next = prev.filter((k) => k !== key);
        if (stateRef.current.activeSessionKey === key) {
          setActiveSessionKey(next[0] ?? 'commute');
        }
        return next;
      });
      setSessions((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setProgress((p) => ({ ...p, message: '선택한 차수 노선을 삭제했습니다.' }));
    },
    [pushHistory]
  );

  const cloneCommuteToCurrentSession = useCallback(() => {
    if (activeSessionKey === 'commute') return;
    pushHistory();
    setSessions((prev) => {
      const commuteStops = prev.commute?.stops ?? [];
      const reversed: StopInput[] = [...commuteStops].reverse().map((s) => ({ ...s }));
      const curr = prev[activeSessionKey];
      if (!curr) return prev;
      const sessConfig: BusConfig = {
        ...stateRef.current.config,
        direction: curr.direction,
        targetArrivalTime: curr.anchorTime,
      };
      return {
        ...prev,
        [activeSessionKey]: {
          ...curr,
          stops: reversed,
          legOverrides: {},
          candidatePlans: generateLocalCandidatePlans(reversed, sessConfig, {}),
          activePlanIndex: 0,
        },
      };
    });
    setProgress((p) => ({
      ...p,
      message: `등교 정류장을 역순으로 [${activeSession.label}] 노선에 복제했습니다.`,
      error: undefined,
    }));
  }, [activeSessionKey, activeSession.label, pushHistory]);

  const mutateActiveSessionStops = useCallback(
    (updater: (prevStops: StopInput[]) => StopInput[]) => {
      pushHistory();
      setSessions((prev) => {
        const key = stateRef.current.activeSessionKey;
        const curr = prev[key];
        if (!curr) return prev;
        const nextStops = updater(curr.stops);
        const sessConfig: BusConfig = {
          ...stateRef.current.config,
          direction: curr.direction,
          targetArrivalTime: curr.anchorTime,
        };
        return {
          ...prev,
          [key]: {
            ...curr,
            stops: nextStops,
            candidatePlans: curr.candidatePlans.map((plan) =>
              recalculatePlan({
                plan,
                allStops: nextStops,
                config: sessConfig,
                legOverrides: curr.legOverrides,
              })
            ),
          },
        };
      });
    },
    [pushHistory]
  );

  const addStop = useCallback(
    (stop: Omit<StopInput, 'id'>) => {
      const newStop: StopInput = { ...stop, id: `stop-${Date.now()}` };
      mutateActiveSessionStops((prev) => [...prev, newStop]);
    },
    [mutateActiveSessionStops]
  );

  const updateStop = useCallback(
    (stopId: string, patch: Partial<StopInput>) => {
      mutateActiveSessionStops((prev) =>
        prev.map((s) => (s.id === stopId ? { ...s, ...patch } : s))
      );
    },
    [mutateActiveSessionStops]
  );

  const removeStop = useCallback(
    (stopId: string) => {
      mutateActiveSessionStops((prev) => prev.filter((s) => s.id !== stopId));
    },
    [mutateActiveSessionStops]
  );

  const bulkImportStops = useCallback(
    (newStops: StopInput[], mode: 'replace' | 'append') => {
      if (newStops.length === 0) return;
      pushHistory();
      setSessions((prev) => {
        const key = stateRef.current.activeSessionKey;
        const curr = prev[key];
        if (!curr) return prev;
        const nextStops = mode === 'replace' ? newStops : [...curr.stops, ...newStops];
        const sessConfig: BusConfig = {
          ...stateRef.current.config,
          direction: curr.direction,
          targetArrivalTime: curr.anchorTime,
        };
        return {
          ...prev,
          [key]: {
            ...curr,
            stops: nextStops,
            legOverrides: mode === 'replace' ? {} : curr.legOverrides,
            candidatePlans: generateLocalCandidatePlans(nextStops, sessConfig, {}),
            activePlanIndex: 0,
          },
        };
      });
      setProgress((p) => ({
        ...p,
        message: `[${activeSession.label}] 노선에 정류장 ${newStops.length}곳을 일괄 반영하고 균형 배차를 완료했습니다.`,
        error: undefined,
      }));
    },
    [pushHistory, activeSession.label]
  );

  const rebalanceLocally = useCallback(() => {
    pushHistory();
    setSessions((prev) => {
      const key = stateRef.current.activeSessionKey;
      const curr = prev[key];
      if (!curr) return prev;
      const sessConfig: BusConfig = {
        ...stateRef.current.config,
        direction: curr.direction,
        targetArrivalTime: curr.anchorTime,
      };
      return {
        ...prev,
        [key]: {
          ...curr,
          candidatePlans: generateLocalCandidatePlans(curr.stops, sessConfig, curr.legOverrides),
          activePlanIndex: 0,
        },
      };
    });
    setProgress((prev) => ({
      ...prev,
      message: `[${activeSession.label}] 로컬 결정론적 알고리즘으로 실정원 균형 배차안 2종을 다시 계산했습니다.`,
      error: undefined,
    }));
  }, [pushHistory, activeSession.label]);

  const setActivePlanIndex = useCallback((index: number) => {
    setSessions((prev) => {
      const key = stateRef.current.activeSessionKey;
      const curr = prev[key];
      if (!curr) return prev;
      return { ...prev, [key]: { ...curr, activePlanIndex: index } };
    });
  }, []);

  const moveStop = useCallback(
    (stopId: string, targetBusNumber: number, targetIndex?: number) => {
      pushHistory();
      setSessions((prev) => {
        const key = stateRef.current.activeSessionKey;
        const curr = prev[key];
        if (!curr) return prev;
        const sessConfig: BusConfig = {
          ...stateRef.current.config,
          direction: curr.direction,
          targetArrivalTime: curr.anchorTime,
        };
        return {
          ...prev,
          [key]: {
            ...curr,
            candidatePlans: curr.candidatePlans.map((plan, idx) =>
              idx === curr.activePlanIndex
                ? moveStopBetweenBuses({
                    plan,
                    stopId,
                    targetBusNumber,
                    targetIndex,
                    allStops: curr.stops,
                    config: sessConfig,
                    legOverrides: curr.legOverrides,
                  })
                : plan
            ),
          },
        };
      });
    },
    [pushHistory]
  );

  const setLegDurationOverride = useCallback(
    (fromId: string | 'SCHOOL', toId: string | 'SCHOOL', minutes: number) => {
      const overrideKey = makeLegKey(fromId, toId);
      setSessions((prev) => {
        const key = stateRef.current.activeSessionKey;
        const curr = prev[key];
        if (!curr) return prev;
        const nextOverrides = {
          ...curr.legOverrides,
          [overrideKey]: Math.max(1, Math.min(120, minutes)),
        };
        const sessConfig: BusConfig = {
          ...stateRef.current.config,
          direction: curr.direction,
          targetArrivalTime: curr.anchorTime,
        };
        return {
          ...prev,
          [key]: {
            ...curr,
            legOverrides: nextOverrides,
            candidatePlans: curr.candidatePlans.map((plan) =>
              recalculatePlan({
                plan,
                allStops: curr.stops,
                config: sessConfig,
                legOverrides: nextOverrides,
              })
            ),
          },
        };
      });
    },
    []
  );

  const resetLegOverrides = useCallback(() => {
    setSessions((prev) => {
      const key = stateRef.current.activeSessionKey;
      const curr = prev[key];
      if (!curr) return prev;
      const sessConfig: BusConfig = {
        ...stateRef.current.config,
        direction: curr.direction,
        targetArrivalTime: curr.anchorTime,
      };
      return {
        ...prev,
        [key]: {
          ...curr,
          legOverrides: {},
          candidatePlans: curr.candidatePlans.map((plan) =>
            recalculatePlan({
              plan,
              allStops: curr.stops,
              config: sessConfig,
              legOverrides: {},
            })
          ),
        },
      };
    });
  }, []);

  const applyPreset = useCallback(
    (presetId: string) => {
      const builtIn = ROUTE_PRESETS.find((p) => p.id === presetId);
      if (builtIn) {
        pushHistory();
        const nextCfg: BusConfig = {
          ...builtIn.config,
          weatherAlert: 'normal',
          vehicles: resolveBusVehicles(builtIn.config),
        };
        const nextDrafts = buildDefaultSessionsFromCommute(nextCfg, builtIn.stops);
        const order = Object.keys(nextDrafts);
        setSelectedPresetId(builtIn.id);
        setConfig(nextCfg);
        setSessions(hydrateAllSessions(nextDrafts, nextCfg));
        setSessionOrder(order);
        setActiveSessionKey(order[0] ?? 'commute');
        setFallbackCitations(builtIn.sampleCitations);
        setMapsSnapshot(null);
        setMapsFromCache(false);
        setIsNoticeCustomEdited(false);
        if (Object.keys(builtIn.sampleLocalRiders).length > 0) {
          setLocalRiderMap(builtIn.sampleLocalRiders);
          void saveLocalRiderMap(builtIn.sampleLocalRiders, 'default');
        }
        setProgress({
          stage1: 'idle',
          stage2: 'idle',
          stage3: 'idle',
          message: `"${builtIn.label}" 프리셋을 불러왔습니다 (등교·하교 1차·하교 2차 세팅 완료).`,
        });
        return;
      }

      const custom = userPresets.find((p) => p.id === presetId);
      if (custom) {
        pushHistory();
        const nextCfg: BusConfig = {
          ...custom.config,
          vehicles: resolveBusVehicles(custom.config),
        };
        const nextDrafts =
          custom.sessions ?? buildDefaultSessionsFromCommute(nextCfg, custom.stops);
        const order = custom.sessionOrder?.filter((k) => Boolean(nextDrafts[k])) ?? Object.keys(nextDrafts);
        setSelectedPresetId(custom.id);
        setConfig(nextCfg);
        setSessions(hydrateAllSessions(nextDrafts, nextCfg));
        setSessionOrder(order);
        setActiveSessionKey(order[0] ?? 'commute');
        setMapsSnapshot(null);
        setMapsFromCache(false);
        setIsNoticeCustomEdited(false);
        setProgress({
          stage1: 'idle',
          stage2: 'idle',
          stage3: 'idle',
          message: `내 학교 저장 프리셋 "${custom.name}"을(를) 불러왔습니다.`,
        });
      }
    },
    [pushHistory, userPresets]
  );

  const saveCurrentAsUserPreset = useCallback(async (presetName: string) => {
    const cleanName = presetName.trim();
    if (!cleanName) return;
    const preset: SavedRoutePreset = {
      id: `user-preset-${Date.now()}`,
      name: cleanName,
      savedAt: new Date().toISOString(),
      config: stateRef.current.config,
      stops: stateRef.current.sessions.commute?.stops ?? [],
      sessions: serializeSessions(stateRef.current.sessions),
      sessionOrder: stateRef.current.sessionOrder,
    };
    await saveUserPreset(preset);
    const updated = await listUserPresets();
    setUserPresets(updated);
    setSelectedPresetId(preset.id);
    setProgress((p) => ({
      ...p,
      message: `내 학교 노선 "${cleanName}"을(를) 브라우저 IndexedDB에 저장했습니다.`,
      error: undefined,
    }));
  }, []);

  const removeUserPresetById = useCallback(async (presetId: string) => {
    await deleteUserPreset(presetId);
    const updated = await listUserPresets();
    setUserPresets(updated);
    setProgress((p) => ({ ...p, message: '저장된 사용자 프리셋을 삭제했습니다.' }));
  }, []);

  const exportBackupJson = useCallback(
    (includeLocalRiders: boolean): string =>
      buildWorkspaceBackupJson({
        config: stateRef.current.config,
        sessions: serializeSessions(stateRef.current.sessions),
        sessionOrder: stateRef.current.sessionOrder,
        localRiderMap,
        includeLocalRiders,
      }),
    [localRiderMap]
  );

  const importBackupJson = useCallback(
    (rawJson: string) => {
      const payload = parseWorkspaceBackupJson(rawJson);
      pushHistory();
      const nextCfg: BusConfig = {
        ...payload.config,
        vehicles: resolveBusVehicles(payload.config),
      };
      const hydrated = hydrateAllSessions(payload.sessions, nextCfg);
      const order =
        payload.sessionOrder?.filter((k) => Boolean(hydrated[k])) ?? Object.keys(hydrated);
      setConfig(nextCfg);
      setSessions(hydrated);
      setSessionOrder(order);
      setActiveSessionKey(order[0] ?? 'commute');
      setIsNoticeCustomEdited(false);
      if (payload.localRiderMap) {
        setLocalRiderMap(payload.localRiderMap);
        void saveLocalRiderMap(payload.localRiderMap, 'default');
      }
      setProgress((p) => ({
        ...p,
        message: `백업 파일(${payload.config.schoolName})을 성공적으로 복원했습니다${
          payload.includesLocalRiders ? ' (로컬 실명 명단 포함).' : '.'
        }`,
        error: undefined,
      }));
    },
    [pushHistory]
  );

  const updateLocalRidersForStop = useCallback(
    (stopId: string, riders: LocalRiderRecord[]) => {
      setLocalRiderMap((prev) => {
        const next = { ...prev, [stopId]: riders };
        void saveLocalRiderMap(next, 'default');
        return next;
      });
    },
    []
  );

  const bulkMergeLocalRiders = useCallback((records: LocalRiderRecord[]) => {
    setLocalRiderMap((prev) => {
      const next: LocalRiderMap = { ...prev };
      for (const rec of records) {
        const current = next[rec.stopId] ?? [];
        next[rec.stopId] = [...current, rec];
      }
      void saveLocalRiderMap(next, 'default');
      return next;
    });
  }, []);

  const clearAllLocalRiders = useCallback(() => {
    setLocalRiderMap({});
    void saveLocalRiderMap({}, 'default');
  }, []);

  const updateNoticeField = useCallback((patch: Partial<ParentNoticeAndManual>) => {
    setIsNoticeCustomEdited(true);
    setNotice((prev) => ({ ...prev, ...patch }));
  }, []);

  const executeStage1Only = useCallback(
    async (forceRefresh = false) => {
      if (!apiKey.trim()) {
        setProgress((p) => ({
          ...p,
          stage1: 'error',
          error: '상단에 Google AI Studio API 키를 입력한 뒤 실행해 주세요.',
        }));
        return null;
      }

      setProgress((p) => ({
        ...p,
        stage1: 'running',
        message:
          'Stage 1: Google Maps Grounding으로 실제 정류장 위치 및 구간 이동 시간을 조회 중입니다...',
        error: undefined,
      }));

      try {
        const currSession = stateRef.current.sessions[stateRef.current.activeSessionKey];
        const { snapshot, fromCache } = await runStage1MapsGrounding({
          apiKey,
          config: effectiveConfig,
          stops: currSession.stops,
          forceRefresh,
        });
        setMapsSnapshot(snapshot);
        setMapsFromCache(fromCache);
        const allSnaps = await listMapsSnapshots();
        setCachedSnapshotsCount(allSnaps.length);

        mutateActiveSessionStops((prev) =>
          prev.map((s) => {
            const est = snapshot.stopEstimates.find((e) => e.stopId === s.id);
            if (!est) return s;
            return {
              ...s,
              estimatedMinutesToSchool: est.minutesToSchool,
              legMinutesFromPrev: est.minutesToNextDefault,
              boardingNote: est.safeBoardingNote || s.boardingNote,
            };
          })
        );

        setProgress((p) => ({
          ...p,
          stage1: fromCache ? 'cached' : 'done',
          message: fromCache
            ? `Stage 1 캐시 스냅샷을 재사용했습니다 (무료 Maps 한도 보호 · 출처 ${snapshot.placeCitations.length}건).`
            : `Stage 1 완료: Google Maps 출처 ${snapshot.placeCitations.length}건을 확보하고 IndexedDB에 캐시했습니다.`,
        }));
        return snapshot;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setProgress((p) => ({
          ...p,
          stage1: 'error',
          error: `Stage 1(Google Maps) 오류: ${msg}`,
        }));
        return null;
      }
    },
    [apiKey, effectiveConfig, mutateActiveSessionStops]
  );

  const runFullAllocationPipeline = useCallback(
    async (forceMapsRefresh = false) => {
      if (!apiKey.trim()) {
        setProgress({
          stage1: 'error',
          stage2: 'idle',
          stage3: 'idle',
          message: 'API 키가 필요합니다.',
          error:
            '상단에 Google AI Studio API 키(BYOK)를 입력해주세요. 키 없이도 [로컬 재균형]과 드래그 배차·HWPX 출력을 바로 사용할 수 있습니다.',
        });
        return;
      }

      const snapshot = await executeStage1Only(forceMapsRefresh);

      setProgress((p) => ({
        ...p,
        stage2: 'running',
        message: `Stage 2: [${activeSession.label}] Python Code Execution으로 호차별 실정원 균형 배차 및 시각 계산 중입니다...`,
        error: undefined,
      }));

      try {
        const currSession = stateRef.current.sessions[stateRef.current.activeSessionKey];
        const { plans, usedFallback, fallbackReason } = await runStage2CodeExecutionAllocation({
          apiKey,
          config: effectiveConfig,
          stops: currSession.stops,
          mapsSnapshot: snapshot ?? mapsSnapshot,
          legOverrides: currSession.legOverrides,
        });

        pushHistory();
        setSessions((prev) => ({
          ...prev,
          [currSession.key]: {
            ...prev[currSession.key],
            candidatePlans: plans,
            activePlanIndex: 0,
          },
        }));

        setProgress((p) => ({
          ...p,
          stage2: 'done',
          message: usedFallback
            ? fallbackReason || 'Stage 2 응답 폴백으로 로컬 최적화 배차안을 적용했습니다.'
            : `Stage 2 완료: [${activeSession.label}] 실정원 검산을 통과한 후보안 ${plans.length}종을 생성했습니다.`,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setProgress((p) => ({
          ...p,
          stage2: 'error',
          error: `Stage 2(배차 최적화) 오류: ${msg}`,
        }));
      }
    },
    [
      apiKey,
      effectiveConfig,
      activeSession.label,
      mapsSnapshot,
      executeStage1Only,
      pushHistory,
    ]
  );

  const executeStage3Notice = useCallback(async () => {
    if (!activePlan) return;
    if (!apiKey.trim()) {
      setNotice(buildDefaultParentNotice(effectiveConfig, activePlan, activeSession.label));
      setIsNoticeCustomEdited(false);
      setProgress((p) => ({
        ...p,
        stage3: 'done',
        message: 'API 키가 없어 표준 템플릿 기반 가정통신문·동승자 매뉴얼을 생성했습니다.',
        error: undefined,
      }));
      return;
    }

    setProgress((p) => ({
      ...p,
      stage3: 'running',
      message: `Stage 3: [${activeSession.label}] 확정 시간표로 한국어 가정통신문과 안전 매뉴얼을 작성 중입니다...`,
      error: undefined,
    }));

    try {
      const generated = await runStage3ParentNotice({
        apiKey,
        config: effectiveConfig,
        plan: activePlan,
        sessionLabel: activeSession.label,
      });
      setNotice(generated);
      setIsNoticeCustomEdited(true);
      setProgress((p) => ({
        ...p,
        stage3: 'done',
        message: `Stage 3 완료: [${activeSession.label}] 학부모 가정통신문과 동승자 매뉴얼이 생성되었습니다.`,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProgress((p) => ({
        ...p,
        stage3: 'error',
        error: `Stage 3(안내문 생성) 오류: ${msg}`,
      }));
    }
  }, [apiKey, effectiveConfig, activePlan, activeSession.label]);

  const clearMapsCache = useCallback(async () => {
    await clearMapsSnapshots();
    setMapsSnapshot(null);
    setMapsFromCache(false);
    setCachedSnapshotsCount(0);
    setProgress((p) => ({
      ...p,
      stage1: 'idle',
      message: 'IndexedDB Maps 스냅샷 캐시를 초기화했습니다.',
    }));
  }, []);

  const activeCitations = useMemo<PlaceCitation[]>(() => {
    if (mapsSnapshot && mapsSnapshot.placeCitations.length > 0) {
      return mapsSnapshot.placeCitations;
    }
    return fallbackCitations;
  }, [mapsSnapshot, fallbackCitations]);

  const totalLocalRidersCount = useMemo(
    () => Object.values(localRiderMap).reduce((sum, list) => sum + list.length, 0),
    [localRiderMap]
  );

  return {
    apiKey,
    setApiKey,
    doNotSaveApiKey,
    setDoNotSaveApiKey,
    clearApiKey,
    apiKeyTestResult,
    runApiKeyTest,
    selectedPresetId,
    userPresets,
    applyPreset,
    saveCurrentAsUserPreset,
    removeUserPresetById,
    exportBackupJson,
    importBackupJson,
    config: effectiveConfig,
    updateConfig,
    setWeatherAlert,
    updateVehicleSpec,
    activeSessionKey,
    sessions,
    sessionOrder,
    orderedSessions,
    activeSession,
    switchSession,
    addCustomSession,
    updateSessionMeta,
    removeCustomSession,
    cloneCommuteToCurrentSession,
    stops: activeSession.stops,
    addStop,
    updateStop,
    removeStop,
    bulkImportStops,
    legOverrides: activeSession.legOverrides,
    setLegDurationOverride,
    resetLegOverrides,
    candidatePlans: activeSession.candidatePlans,
    activePlan,
    activePlanIndex: activeSession.activePlanIndex,
    setActivePlanIndex,
    rebalanceLocally,
    moveStop,
    siblingSplitWarnings,
    canUndo: pastHistory.length > 0,
    canRedo: futureHistory.length > 0,
    undo,
    redo,
    mapsSnapshot,
    mapsFromCache,
    cachedSnapshotsCount,
    activeCitations,
    localRiderMap,
    totalLocalRidersCount,
    updateLocalRidersForStop,
    bulkMergeLocalRiders,
    clearAllLocalRiders,
    notice,
    updateNoticeField,
    progress,
    executeStage1Only,
    runFullAllocationPipeline,
    executeStage3Notice,
    clearMapsCache,
  };
}
