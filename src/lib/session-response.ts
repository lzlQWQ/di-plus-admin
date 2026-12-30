import { reactive, ref } from 'vue';
import localKey from '/@/constants/local-storage-key-const';
import { localRead, localSave } from '/@/utils/local-util';
import { toId, type Id } from '/@/types/id';

/** 请求发出时的会话快照；响应只影响同一会话。 */
export interface SessionSnapshot {
  token: string;
  generation: number;
  loginStamp: string;
}

export interface Envelope<T = unknown> {
  code: number;
  msg?: string;
  ok?: boolean;
  data?: T;
}

export interface ResponseEffects {
  currentToken: () => string;
  invalidate: () => void;
  notify: (kind: 'error' | 'warning' | 'session', text: string) => void;
  onCleanupIncomplete?: (failedUserIds: Id[], msg: string | undefined, snapshot: SessionSnapshot) => void;
}

export interface SaveFailureInfo {
  code?: number;
  failedUserIds: Id[];
  msg?: string;
}

export interface CleanupFailureReportOptions {
  summary?: string;
  passwordUnavailable?: boolean;
  mode?: 'saved' | 'retry';
}

export interface SessionCleanupState {
  open: boolean;
  mode: 'saved' | 'retry';
  summary: string;
  passwordUnavailable: boolean;
  failedUserIds: Id[];
  sessionExpired: boolean;
  snapshot: SessionSnapshot | null;
}

const STALE_SESSION_ERROR_NAME = 'StaleSessionError';
const sessionGenerationRef = ref(0);
let boundToken = '';
let boundLoginStamp = '';
let boundActive = false;
let stampSequence = 0;
let fallbackLoginStamp = '';

function readStorageValue(key: string, fallback = ''): string {
  try {
    return localRead(key) || '';
  } catch {
    return fallback;
  }
}

export const getSessionGeneration = (): number => sessionGenerationRef.value;

export const getSharedToken = (): string => readStorageValue(localKey.USER_TOKEN);

export const getCurrentLoginStamp = (): string => readStorageValue(localKey.LOGIN_STAMP, fallbackLoginStamp);

export function rotateLoginStamp(): string {
  stampSequence += 1;
  const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${stampSequence}`;
  fallbackLoginStamp = next;
  try {
    localSave(localKey.LOGIN_STAMP, next);
  } catch {
    // 非浏览器测试环境未挂载 localStorage 时保留内存标记
  }
  return next;
}

export function bindTabSession(token: string, loginStamp: string): void {
  boundToken = token;
  boundLoginStamp = loginStamp;
  boundActive = Boolean(token);
}

export function unbindTabSession(): void {
  boundToken = '';
  boundLoginStamp = '';
  boundActive = false;
}

export function getBoundTabSession(): { token: string; loginStamp: string; active: boolean } {
  return { token: boundToken, loginStamp: boundLoginStamp, active: boundActive };
}

export const advanceSession = (): void => {
  sessionGenerationRef.value += 1;
};

export const captureSession = (token?: string): SessionSnapshot => {
  if (token !== undefined) {
    return {
      token,
      generation: sessionGenerationRef.value,
      loginStamp: getCurrentLoginStamp(),
    };
  }
  return {
    token: boundActive ? boundToken : '',
    generation: sessionGenerationRef.value,
    loginStamp: boundActive ? boundLoginStamp : getCurrentLoginStamp(),
  };
};

export const isCurrentSession = (snapshot: SessionSnapshot, token?: string): boolean => {
  if (snapshot.generation !== sessionGenerationRef.value) return false;
  if (snapshot.loginStamp !== getCurrentLoginStamp()) return false;
  if (token !== undefined) {
    return snapshot.token === token;
  }
  const sharedToken = getSharedToken();
  if (boundActive) {
    return snapshot.token === boundToken && snapshot.loginStamp === boundLoginStamp && snapshot.token === sharedToken;
  }
  return snapshot.token === sharedToken;
};

export function createStaleSessionError(): Error {
  const error = new Error('当前登录状态已变更，请求已取消');
  error.name = STALE_SESSION_ERROR_NAME;
  return error;
}

export function isStaleSessionError(error: unknown): boolean {
  return error instanceof Error && error.name === STALE_SESSION_ERROR_NAME;
}

function normalizeFailedUserIds(raw: unknown): Id[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<Id>();
  const result: Id[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const value = item.trim();
      if (value && !seen.has(value)) {
        seen.add(value);
        result.push(value);
      }
    } else if (typeof item === 'number' && Number.isFinite(item)) {
      const value = toId(item);
      if (!seen.has(value)) {
        seen.add(value);
        result.push(value);
      }
    }
  }
  return result;
}

export function readSaveFailure(error: unknown): SaveFailureInfo {
  if (!error || typeof error !== 'object') {
    return { failedUserIds: [] };
  }
  const source = error as {
    code?: unknown;
    msg?: unknown;
    data?: unknown;
    response?: { data?: unknown };
  };
  let envelope: { code?: unknown; msg?: unknown; data?: unknown } | undefined;
  if (source.data && typeof source.data === 'object' && typeof (source.data as { code?: unknown }).code === 'number') {
    envelope = source.data as { code?: unknown; msg?: unknown; data?: unknown };
  } else if (
    source.response?.data &&
    typeof source.response.data === 'object' &&
    typeof (source.response.data as { code?: unknown }).code === 'number'
  ) {
    envelope = source.response.data as { code?: unknown; msg?: unknown; data?: unknown };
  } else if (typeof source.code === 'number') {
    envelope = source;
  }
  if (!envelope) {
    return { failedUserIds: [] };
  }
  const payload = envelope.data && typeof envelope.data === 'object' ? (envelope.data as { failedUserIds?: unknown }) : undefined;
  return {
    code: typeof envelope.code === 'number' ? envelope.code : undefined,
    msg: typeof envelope.msg === 'string' ? envelope.msg : undefined,
    failedUserIds: normalizeFailedUserIds(payload?.failedUserIds),
  };
}

export const sessionCleanupState = reactive<SessionCleanupState>({
  open: false,
  mode: 'saved',
  summary: '',
  passwordUnavailable: false,
  failedUserIds: [],
  sessionExpired: false,
  snapshot: null,
});

export function reportSessionCleanupIncomplete(failedUserIds: Id[], options: CleanupFailureReportOptions = {}): void {
  const normalizedIds = normalizeFailedUserIds(failedUserIds);
  const mode = options.mode ?? 'saved';
  const currentSnapshot = captureSession();
  const sameSession = Boolean(
    sessionCleanupState.open &&
      sessionCleanupState.snapshot &&
      sessionCleanupState.snapshot.generation === currentSnapshot.generation &&
      sessionCleanupState.snapshot.token === currentSnapshot.token &&
      sessionCleanupState.snapshot.loginStamp === currentSnapshot.loginStamp
  );

  if (mode === 'retry' && sameSession) {
    const merged = new Set<Id>(sessionCleanupState.failedUserIds);
    normalizedIds.forEach((id) => merged.add(id));
    sessionCleanupState.failedUserIds = Array.from(merged);
    sessionCleanupState.mode = 'retry';
    if (options.summary) {
      sessionCleanupState.summary = options.summary;
    }
    if (options.passwordUnavailable) {
      sessionCleanupState.passwordUnavailable = true;
    }
    sessionCleanupState.open = true;
    return;
  }

  if (sameSession && mode === 'saved') {
    const merged = new Set<Id>(sessionCleanupState.failedUserIds);
    normalizedIds.forEach((id) => merged.add(id));
    sessionCleanupState.failedUserIds = Array.from(merged);
    if (options.summary) {
      sessionCleanupState.summary = options.summary;
    }
    if (options.passwordUnavailable) {
      sessionCleanupState.passwordUnavailable = true;
    }
    sessionCleanupState.open = true;
    return;
  }

  sessionCleanupState.open = true;
  sessionCleanupState.mode = mode;
  sessionCleanupState.summary = options.summary || (mode === 'retry' ? '部分账号下线或缓存清理仍未完成' : '修改已保存，但部分账号下线或缓存清理未完成');
  sessionCleanupState.passwordUnavailable = Boolean(options.passwordUnavailable);
  sessionCleanupState.failedUserIds = normalizedIds;
  sessionCleanupState.sessionExpired = false;
  sessionCleanupState.snapshot = currentSnapshot;
}

export function removeCleanupFailedUserId(id: Id): void {
  sessionCleanupState.failedUserIds = sessionCleanupState.failedUserIds.filter((item) => item !== id);
}

export function markSessionCleanupExpired(): void {
  if (sessionCleanupState.open) {
    sessionCleanupState.sessionExpired = true;
  }
}

export function closeSessionCleanupDialog(): void {
  sessionCleanupState.open = false;
  sessionCleanupState.mode = 'saved';
  sessionCleanupState.summary = '';
  sessionCleanupState.passwordUnavailable = false;
  sessionCleanupState.failedUserIds = [];
  sessionCleanupState.sessionExpired = false;
  sessionCleanupState.snapshot = null;
}

/** 业务失败与认证终止分别处理；并发失效响应只提示一次。 */
export function createSessionResponseHandler(effects: ResponseEffects) {
  let notifiedGeneration: number | undefined;
  return (response: Envelope, snapshot: SessionSnapshot): boolean => {
    if (response.code === 0) return isCurrentSession(snapshot, effects.currentToken());
    const terminating = [30007, 30008, 30012].includes(response.code);
    if (!isCurrentSession(snapshot, effects.currentToken())) return false;
    if (terminating && snapshot.token) {
      if (notifiedGeneration !== snapshot.generation) {
        notifiedGeneration = snapshot.generation;
        const fallback =
          response.code === 30008
            ? '账号状态异常，请联系管理员'
            : response.code === 30012
              ? '长时间未操作，请重新登录'
              : '登录已失效，请重新登录';
        // 先清理上一代独立弹窗，再显示仍须留给用户的失效提示。
        effects.invalidate();
        effects.notify('session', response.msg || fallback);
      }
    } else if (response.code === 30039) {
      const payload = response.data && typeof response.data === 'object' ? (response.data as { failedUserIds?: unknown }) : undefined;
      const failedUserIds = normalizeFailedUserIds(payload?.failedUserIds);
      if (effects.onCleanupIncomplete) {
        effects.onCleanupIncomplete(failedUserIds, response.msg, snapshot);
      } else {
        effects.notify('warning', response.msg || '操作已保存，但部分账号下线或缓存清理未完成');
      }
    } else if (response.code === 30004) {
      effects.notify('error', '请求结果未知，请刷新核对后再操作');
    } else if (response.code === 30010 || response.code === 30011) {
      effects.notify('warning', response.msg || (response.code === 30010 ? '账号已锁定，请稍后重试' : '登录失败次数提醒'));
    } else {
      effects.notify('error', response.msg || (response.code === 30005 ? '权限不足，请联系管理员' : '请求失败，请稍后重试'));
    }
    return false;
  };
}
