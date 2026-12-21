/** 请求发出时的会话快照；响应只影响同一会话。 */
export interface SessionSnapshot { token: string; generation: number }
let generation = 0;
export const advanceSession = () => { generation += 1; };
export const captureSession = (token: string): SessionSnapshot => ({ token, generation });
export const isCurrentSession = (snapshot: SessionSnapshot, token: string) => snapshot.token === token && snapshot.generation === generation;

interface Envelope { code: number; msg?: string }
interface ResponseEffects {
  currentToken: () => string;
  invalidate: () => void;
  notify: (kind: 'error' | 'warning' | 'session', text: string) => void;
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
        const fallback = response.code === 30008 ? '账号状态异常，请联系管理员' : response.code === 30012 ? '长时间未操作，请重新登录' : '登录已失效，请重新登录';
        effects.notify('session', response.msg || fallback);
        effects.invalidate();
      }
    } else if (response.code === 30010 || response.code === 30011) {
      effects.notify('warning', response.msg || (response.code === 30010 ? '账号已锁定，请稍后重试' : '登录失败次数提醒'));
    } else {
      effects.notify('error', response.msg || (response.code === 30005 ? '权限不足，请联系管理员' : '请求失败，请稍后重试'));
    }
    return false;
  };
}
