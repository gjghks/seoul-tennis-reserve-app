import { useCallback, useEffect, useReducer, useState } from 'react';
import { useSWRConfig } from 'swr';
import type { User } from '@supabase/supabase-js';
import type { ToastType } from '@/contexts/ToastContext';
import type {
  CourtSurface,
  GameRecord,
  LocationType,
  MatchFormat,
  MatchResult,
  MatchScore,
  MatchType,
} from '@/lib/constants/tennis';
import { parseKST, toDateTimeLocalValue } from '@/lib/date';
import { useRefreshLists } from '@/lib/hooks/useRefreshLists';
import { EDITS_LOST_MESSAGE, useCreateRequest } from '@/lib/hooks/useCreateRequest';
import { sendJson } from '@/lib/utils/sendJson';
import { inferResult, validateScore } from '@/lib/utils/tennis';

interface RecordFormProps {
  mode: 'create' | 'edit';
  initialData?: GameRecord;
  onSuccess?: (record: GameRecord) => void;
}

interface UseRecordFormArgs extends RecordFormProps {
  user: User | null;
  showToast: (message: string, type?: ToastType) => void;
  prefillCourtName: string | null;
  prefillDistrict: string | null;
}

interface RecordFormState {
  playedAt: string;
  matchType: MatchType;
  matchFormat: MatchFormat;
  locationType: LocationType;
  courtId: string | null;
  courtName: string;
  district: string | null;
  score: MatchScore;
  result: MatchResult | null;
  isAutoInferred: boolean;
  courtSurface: CourtSurface | '';
  opponentName: string;
  opponentLevel: string;
  durationMinutes: string;
  cost: string;
  notes: string;
  validationErrors: Record<string, string>;
}

type RecordFormAction =
  | { type: 'setPlayedAt'; payload: string }
  | { type: 'setMatchType'; payload: MatchType }
  | { type: 'setMatchFormat'; payload: MatchFormat }
  | {
      type: 'setLocation';
      payload: {
        locationType: LocationType;
        courtId: string | null;
        courtName: string;
        district: string | null;
      };
    }
  | { type: 'setScore'; payload: MatchScore }
  | { type: 'setResult'; payload: MatchResult }
  | { type: 'setCourtSurface'; payload: CourtSurface | '' }
  | { type: 'setOpponentName'; payload: string }
  | { type: 'setOpponentLevel'; payload: string }
  | { type: 'setDurationMinutes'; payload: string }
  | { type: 'setCost'; payload: string }
  | { type: 'setNotes'; payload: string }
  | { type: 'setValidationErrors'; payload: Record<string, string> }
  | {
      type: 'applyQueryPrefill';
      payload: { courtName: string | null; district: string | null };
    };

function getInitialPlayedAt(initialData?: GameRecord): string {
  return toDateTimeLocalValue(initialData?.played_at || new Date());
}

function createInitialState(initialData?: GameRecord): RecordFormState {
  return {
    playedAt: getInitialPlayedAt(initialData),
    matchType: initialData?.match_type || 'singles',
    matchFormat: initialData?.match_format || '6game_1set',
    locationType: initialData?.location_type || 'seoul_court',
    courtId: initialData?.court_id || null,
    courtName: initialData?.court_name || '',
    district: initialData?.district || null,
    score: initialData?.score || { sets: [{ my: 0, opp: 0 }] },
    result: initialData?.result || null,
    isAutoInferred: false,
    courtSurface: initialData?.court_surface || '',
    opponentName: initialData?.opponent_name || '',
    opponentLevel: initialData?.opponent_level || '',
    durationMinutes: initialData?.duration_minutes?.toString() || '',
    cost: initialData?.cost?.toString() || '',
    notes: initialData?.notes || '',
    validationErrors: {},
  };
}

function recordFormReducer(state: RecordFormState, action: RecordFormAction): RecordFormState {
  switch (action.type) {
    case 'setPlayedAt':
      return { ...state, playedAt: action.payload };
    case 'setMatchType':
      return { ...state, matchType: action.payload };
    case 'setMatchFormat':
      return { ...state, matchFormat: action.payload };
    case 'setLocation':
      return {
        ...state,
        locationType: action.payload.locationType,
        courtId: action.payload.courtId,
        courtName: action.payload.courtName,
        district: action.payload.district,
      };
    case 'setScore': {
      // 기권은 점수로 알 수 없어 회원이 직접 고른 결과다.
      if (state.result === 'retired') return { ...state, score: action.payload };
      const inferred = inferResult(action.payload);
      if (inferred) {
        return {
          ...state,
          score: action.payload,
          result: inferred,
          isAutoInferred: true,
        };
      }
      return { ...state, score: action.payload };
    }
    case 'setResult':
      return { ...state, result: action.payload, isAutoInferred: false };
    case 'setCourtSurface':
      return { ...state, courtSurface: action.payload };
    case 'setOpponentName':
      return { ...state, opponentName: action.payload };
    case 'setOpponentLevel':
      return { ...state, opponentLevel: action.payload };
    case 'setDurationMinutes':
      return { ...state, durationMinutes: action.payload };
    case 'setCost':
      return { ...state, cost: action.payload };
    case 'setNotes':
      return { ...state, notes: action.payload };
    case 'setValidationErrors':
      return { ...state, validationErrors: action.payload };
    case 'applyQueryPrefill': {
      let nextState = state;

      if (action.payload.courtName) {
        nextState = {
          ...nextState,
          courtName: action.payload.courtName,
          locationType: 'custom',
        };
      }

      if (action.payload.district) {
        nextState = {
          ...nextState,
          district: action.payload.district,
        };
      }

      return nextState;
    }
    default:
      return state;
  }
}

export default function useRecordForm({
  mode,
  initialData,
  onSuccess,
  user,
  showToast,
  prefillCourtName,
  prefillDistrict,
}: UseRecordFormArgs) {
  const refreshLists = useRefreshLists();
  const { mutate } = useSWRConfig();
  const [state, dispatch] = useReducer(recordFormReducer, initialData, createInitialState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const createRequest = useCreateRequest();
  const recordId = initialData?.id;
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'create' && !initialData) {
      dispatch({
        type: 'applyQueryPrefill',
        payload: {
          courtName: prefillCourtName,
          district: prefillDistrict,
        },
      });
    }
  }, [mode, initialData, prefillCourtName, prefillDistrict]);

  const handleUploadProgressChange = useCallback((progress: string | null) => {
    setUploadProgress(progress);
  }, []);

  const handleErrorChange = useCallback((message: string | null) => {
    setError(message);
  }, []);

  const validate = useCallback(() => {
    const newErrors: Record<string, string> = {};
    let validationError: string | null = null;

    if (!state.courtName.trim()) {
      newErrors.courtName = '장소(코트 이름)를 입력해주세요.';
      validationError = '장소(코트 이름)를 입력해주세요.';
    }

    const scoreValidation = validateScore(state.score);
    if (!scoreValidation.valid) {
      newErrors.score = scoreValidation.error || '스코어가 올바르지 않습니다.';
      validationError = scoreValidation.error || '스코어가 올바르지 않습니다.';
    }

    if (!state.result) {
      newErrors.result = '경기 결과를 선택해주세요.';
      validationError = '경기 결과를 선택해주세요.';
    }

    dispatch({ type: 'setValidationErrors', payload: newErrors });
    setError(validationError);

    return Object.keys(newErrors).length === 0;
  }, [state.courtName, state.score, state.result]);

  const submit = useCallback(
    async (uploadAndGetImageUrls: () => Promise<string[]>) => {
      if (!user) {
        showToast('로그인이 풀렸습니다. 새 탭에서 로그인한 뒤 다시 저장해주세요.', 'error');
        return;
      }

      if (!validate()) {
        return;
      }

      setIsSubmitting(true);
      setError(null);

      try {
        const finalImageUrls = await uploadAndGetImageUrls();

        const payload = {
          played_at: parseKST(state.playedAt).toISOString(),
          duration_minutes: state.durationMinutes ? parseInt(state.durationMinutes, 10) : null,
          location_type: state.locationType,
          court_id: state.courtId,
          court_name: state.courtName,
          district: state.district,
          match_type: state.matchType,
          match_format: state.matchFormat,
          score: state.score,
          result: state.result,
          court_surface: state.courtSurface || null,
          opponent_name: state.opponentName || null,
          opponent_level: state.opponentLevel || null,
          cost: state.cost ? parseInt(state.cost, 10) : null,
          notes: state.notes || null,
          images: finalImageUrls,
        };

        const fallback = '기록 저장에 실패했습니다.';
        const { data, editsLost } = mode === 'create'
          ? await createRequest<{ record: GameRecord }>('/api/records', payload, fallback)
          : { data: await sendJson<{ record: GameRecord }>(`/api/records/${recordId}`, 'PUT', payload, fallback), editsLost: false };

        // 이어서 열리는 상세 화면과 다시 여는 수정 폼이 고치기 전 기록을 쓰지 않게 한다.
        void mutate(`/api/records/${data.record.id}`, { record: data.record }, { revalidate: false });
        void refreshLists('records');
        if (editsLost) showToast(EDITS_LOST_MESSAGE, 'info');
        else showToast(mode === 'create' ? '경기 기록이 저장되었습니다.' : '경기 기록이 수정되었습니다.', 'success');
        // 화면이 바뀔 때까지 버튼을 막아 같은 기록이 두 번 저장되지 않게 한다.
        onSuccess?.(data.record);
      } catch (submitError) {
        setError(
          submitError instanceof Error
            ? submitError.message
            : '기록 저장 중 오류가 발생했습니다.'
        );
        setIsSubmitting(false);
      } finally {
        setUploadProgress(null);
      }
    },
    [
      user,
      validate,
      state.playedAt,
      state.durationMinutes,
      state.locationType,
      state.courtId,
      state.courtName,
      state.district,
      state.matchType,
      state.matchFormat,
      state.score,
      state.result,
      state.courtSurface,
      state.opponentName,
      state.opponentLevel,
      state.cost,
      state.notes,
      mode,
      createRequest,
      recordId,
      showToast,
      onSuccess,
      refreshLists,
      mutate,
    ]
  );

  return {
    state,
    isSubmitting,
    error,
    uploadProgress,
    submit,
    setPlayedAt: (value: string) => dispatch({ type: 'setPlayedAt', payload: value }),
    setMatchType: (value: MatchType) => dispatch({ type: 'setMatchType', payload: value }),
    setMatchFormat: (value: MatchFormat) => dispatch({ type: 'setMatchFormat', payload: value }),
    setLocation: (value: {
      locationType: LocationType;
      courtId: string | null;
      courtName: string;
      district: string | null;
    }) => dispatch({ type: 'setLocation', payload: value }),
    setScore: (value: MatchScore) => dispatch({ type: 'setScore', payload: value }),
    setResult: (value: MatchResult) => dispatch({ type: 'setResult', payload: value }),
    setCourtSurface: (value: CourtSurface | '') =>
      dispatch({ type: 'setCourtSurface', payload: value }),
    setOpponentName: (value: string) => dispatch({ type: 'setOpponentName', payload: value }),
    setOpponentLevel: (value: string) => dispatch({ type: 'setOpponentLevel', payload: value }),
    setDurationMinutes: (value: string) =>
      dispatch({ type: 'setDurationMinutes', payload: value }),
    setCost: (value: string) => dispatch({ type: 'setCost', payload: value }),
    setNotes: (value: string) => dispatch({ type: 'setNotes', payload: value }),
    handleUploadProgressChange,
    handleErrorChange,
  };
}
