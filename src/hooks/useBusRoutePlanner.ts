import { useCallback, useEffect, useMemo, useState } from 'react';
import { ROUTE_PRESETS } from '../data/samplePresets';
import {
  buildDefaultParentNotice,
  runStage1MapsGrounding,
  runStage2CodeExecutionAllocation,
  runStage3ParentNotice,
} from '../services/gemini/busRoutePipeline';
import {
  buildMapsCacheKey,
  clearMapsSnapshots,
  getCachedMapsSnapshot,
  loadLocalRiderMap,
  loadSavedApiKey,
  loadWorkspaceDraft,
  saveApiKey,
  saveLocalRiderMap,
  saveWorkspaceDraft,
} from '../services/storage/busRouteDb';
import {
  generateLocalCandidatePlans,
  makeLegKey,
  moveStopBetweenBuses,
  recalculatePlan,
} from '../services/verifier/routeVerifier';
import type {
  BusConfig,
  BusRoutePlan,
  LegDurationOverrides,
  LocalRiderMap,
  LocalRiderRecord,
  MapsSnapshot,
  ParentNoticeAndManual,
  PipelineProgress,
  PlaceCitation,
  StopInput,
} from '../types/busRoute';

const INITIAL_PRESET = ROUTE_PRESETS[0];

export function useBusRoutePlanner() {
  const savedDraft = useMemo(() => loadWorkspaceDraft(), []);

  const [apiKey, setApiKeyState] = useState<string>(() => loadSavedApiKey());
  const [selectedPresetId, setSelectedPresetId] = useState<string>(INITIAL_PRESET.id);
  const [config, setConfig] = useState<BusConfig>(
    () => savedDraft?.config ?? INITIAL_PRESET.config
  );
  const [stops, setStops] = useState<StopInput[]>(
    () => savedDraft?.stops ?? INITIAL_PRESET.stops
  );
  const [legOverrides, setLegOverrides] = useState<LegDurationOverrides>({});

  const [candidatePlans, setCandidatePlans] = useState<BusRoutePlan[]>(() =>
    generateLocalCandidatePlans(
      savedDraft?.stops ?? INITIAL_PRESET.stops,
      savedDraft?.config ?? INITIAL_PRESET.config,
      {}
    )
  );
  const [activePlanIndex, setActivePlanIndex] = useState<number>(0);

  const [mapsSnapshot, setMapsSnapshot] = useState<MapsSnapshot | null>(null);
  const [mapsFromCache, setMapsFromCache] = useState<boolean>(false);
  const [fallbackCitations, setFallbackCitations] = useState<PlaceCitation[]>(
    INITIAL_PRESET.sampleCitations
  );

  const [localRiderMap, setLocalRiderMap] = useState<LocalRiderMap>(
    INITIAL_PRESET.sampleLocalRiders
  );

  const activePlan = candidatePlans[activePlanIndex] ?? candidatePlans[0];

  const [notice, setNotice] = useState<ParentNoticeAndManual>(() =>
    buildDefaultParentNotice(
      savedDraft?.config ?? INITIAL_PRESET.config,
      candidatePlans[0]
    )
  );
  const [isNoticeCustomEdited, setIsNoticeCustomEdited] = useState<boolean>(false);

  const [progress, setProgress] = useState<PipelineProgress>({
    stage1: 'idle',
    stage2: 'idle',
    stage3: 'idle',
    message: '샘플 노선이 로드되었습니다. 정류장을 드래그하거나 AI 자동 배차를 실행해 보세요.',
  });

  // 초기 IndexedDB 로컬 명단 및 캐시 스냅샷 복원
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const savedRiders = await loadLocalRiderMap('default');
      if (!cancelled && Object.keys(savedRiders).length > 0) {
        setLocalRiderMap(savedRiders);
      }
      const key = buildMapsCacheKey(config, stops);
      const cached = await getCachedMapsSnapshot(key);
      if (!cancelled && cached) {
        setMapsSnapshot(cached);
        setMapsFromCache(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // 최초 마운트 시 1회 복원
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 작업 초안 자동 저장
  useEffect(() => {
    saveWorkspaceDraft(config, stops);
  }, [config, stops]);

  // 설정/정류장/구간시간 오버라이드 변경 시 현재 후보안들의 시각 및 정원 즉시 재계산
  useEffect(() => {
    setCandidatePlans((prev) =>
      prev.map((plan) =>
        recalculatePlan({
          plan,
          allStops: stops,
          config,
          legOverrides,
        })
      )
    );
  }, [config, stops, legOverrides]);

  // 사용자가 안내문을 수동 편집하지 않았다면 배차안 변경에 맞춰 기본 안내문 자동 동기화
  useEffect(() => {
    if (!isNoticeCustomEdited && activePlan) {
      setNotice(buildDefaultParentNotice(config, activePlan));
    }
  }, [config, activePlan, isNoticeCustomEdited]);

  const setApiKey = useCallback((key: string) => {
    setApiKeyState(key);
    saveApiKey(key);
  }, []);

  const updateConfig = useCallback((patch: Partial<BusConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyPreset = useCallback((presetId: string) => {
    const preset = ROUTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setConfig(preset.config);
    setStops(preset.stops);
    setLegOverrides({});
    setFallbackCitations(preset.sampleCitations);
    setMapsSnapshot(null);
    setMapsFromCache(false);
    const nextPlans = generateLocalCandidatePlans(preset.stops, preset.config, {});
    setCandidatePlans(nextPlans);
    setActivePlanIndex(0);
    setIsNoticeCustomEdited(false);
    setNotice(buildDefaultParentNotice(preset.config, nextPlans[0]));
    if (Object.keys(preset.sampleLocalRiders).length > 0) {
      setLocalRiderMap(preset.sampleLocalRiders);
      void saveLocalRiderMap(preset.sampleLocalRiders, 'default');
    }
    setProgress({
      stage1: 'idle',
      stage2: 'idle',
      stage3: 'idle',
      message: `"${preset.label}" 프리셋을 불러왔습니다.`,
    });
  }, []);

  const addStop = useCallback(
    (stop: Omit<StopInput, 'id'>) => {
      const id = `stop-${Date.now()}`;
      const newStop: StopInput = { ...stop, id };
      setStops((prev) => [...prev, newStop]);
    },
    []
  );

  const updateStop = useCallback((stopId: string, patch: Partial<StopInput>) => {
    setStops((prev) => prev.map((s) => (s.id === stopId ? { ...s, ...patch } : s)));
  }, []);

  const removeStop = useCallback((stopId: string) => {
    setStops((prev) => prev.filter((s) => s.id !== stopId));
  }, []);

  const rebalanceLocally = useCallback(() => {
    const nextPlans = generateLocalCandidatePlans(stops, config, legOverrides);
    setCandidatePlans(nextPlans);
    setActivePlanIndex(0);
    setProgress((prev) => ({
      ...prev,
      message: '로컬 결정론적 알고리즘으로 호차별 실정원 균형 배차안 2종을 다시 계산했습니다.',
      error: undefined,
    }));
  }, [stops, config, legOverrides]);

  const moveStop = useCallback(
    (stopId: string, targetBusNumber: number, targetIndex?: number) => {
      setCandidatePlans((prev) =>
        prev.map((plan, idx) =>
          idx === activePlanIndex
            ? moveStopBetweenBuses({
                plan,
                stopId,
                targetBusNumber,
                targetIndex,
                allStops: stops,
                config,
                legOverrides,
              })
            : plan
        )
      );
    },
    [activePlanIndex, stops, config, legOverrides]
  );

  const setLegDurationOverride = useCallback(
    (fromStopId: string, toStopId: string | 'SCHOOL', minutes: number) => {
      const key = makeLegKey(fromStopId, toStopId);
      setLegOverrides((prev) => ({ ...prev, [key]: Math.max(1, Math.min(120, minutes)) }));
    },
    []
  );

  const resetLegOverrides = useCallback(() => {
    setLegOverrides({});
  }, []);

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

  const updateNoticeField = useCallback(
    (patch: Partial<ParentNoticeAndManual>) => {
      setIsNoticeCustomEdited(true);
      setNotice((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  /**
   * Stage 1 단독 실행 또는 강제 갱신 (Google Maps Grounding)
   */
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
        message: 'Stage 1: Google Maps Grounding으로 실제 정류장 위치 및 구간 이동 시간을 조회 중입니다...',
        error: undefined,
      }));

      try {
        const { snapshot, fromCache } = await runStage1MapsGrounding({
          apiKey,
          config,
          stops,
          forceRefresh,
        });
        setMapsSnapshot(snapshot);
        setMapsFromCache(fromCache);

        // 추정 소요시간을 정류장 목록에 부드럽게 반영
        setStops((prev) =>
          prev.map((s) => {
            const est = snapshot.stopEstimates.find((e) => e.stopId === s.id);
            if (!est) return s;
            return {
              ...s,
              estimatedMinutesToSchool: est.minutesToSchool,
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
    [apiKey, config, stops]
  );

  /**
   * Stage 1 → Stage 2 연속 실행 (Google Maps + Python Code Execution)
   */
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
        message:
          'Stage 2: Python Code Execution으로 실정원 균형 배차 및 정류장별 탑승 시각을 역산 중입니다...',
        error: undefined,
      }));

      try {
        const plans = await runStage2CodeExecutionAllocation({
          apiKey,
          config,
          stops,
          mapsSnapshot: snapshot ?? mapsSnapshot,
          legOverrides,
        });
        setCandidatePlans(plans);
        setActivePlanIndex(0);
        setProgress((p) => ({
          ...p,
          stage2: 'done',
          message: `Stage 2 완료: 실정원 검산을 통과한 후보안 ${plans.length}종을 생성했습니다.`,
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
    [apiKey, config, stops, mapsSnapshot, legOverrides, executeStage1Only]
  );

  /**
   * Stage 3: 학부모 가정통신문 & 동승 안전도우미 매뉴얼 AI 생성
   */
  const executeStage3Notice = useCallback(async () => {
    if (!activePlan) return;
    if (!apiKey.trim()) {
      setNotice(buildDefaultParentNotice(config, activePlan));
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
      message: 'Stage 3: 확정 시간표를 바탕으로 한국어 가정통신문과 안전 매뉴얼을 작성 중입니다...',
      error: undefined,
    }));

    try {
      const generated = await runStage3ParentNotice({
        apiKey,
        config,
        plan: activePlan,
      });
      setNotice(generated);
      setIsNoticeCustomEdited(true);
      setProgress((p) => ({
        ...p,
        stage3: 'done',
        message: 'Stage 3 완료: 학부모 가정통신문과 동승자 매뉴얼이 생성되었습니다.',
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProgress((p) => ({
        ...p,
        stage3: 'error',
        error: `Stage 3(안내문 생성) 오류: ${msg}`,
      }));
    }
  }, [apiKey, config, activePlan]);

  const clearMapsCache = useCallback(async () => {
    await clearMapsSnapshots();
    setMapsSnapshot(null);
    setMapsFromCache(false);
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
    () =>
      Object.values(localRiderMap).reduce((sum, list) => sum + list.length, 0),
    [localRiderMap]
  );

  return {
    apiKey,
    setApiKey,
    selectedPresetId,
    applyPreset,
    config,
    updateConfig,
    stops,
    addStop,
    updateStop,
    removeStop,
    legOverrides,
    setLegDurationOverride,
    resetLegOverrides,
    candidatePlans,
    activePlan,
    activePlanIndex,
    setActivePlanIndex,
    rebalanceLocally,
    moveStop,
    mapsSnapshot,
    mapsFromCache,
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
