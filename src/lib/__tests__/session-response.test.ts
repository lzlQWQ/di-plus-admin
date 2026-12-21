import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceSession, captureSession, createSessionResponseHandler } from '../session-response';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '../axios';
import axios from 'axios';
const effects = vi.hoisted(() => ({ token: 'admin-session', notify: vi.fn(), logout: vi.fn() }));
vi.mock('/@/utils/local-util', () => ({ localRead: () => effects.token }));
vi.mock('/@/store', () => ({ store: {} }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ logout: () => { effects.logout(); effects.token = ''; } }) }));
vi.mock('ant-design-vue', () => ({ message: { error: effects.notify }, Modal: { error: effects.notify, warning: effects.notify } }));
vi.mock('../encrypt', () => ({ encryptData: (value: unknown) => value, decryptData: (value: string) => value }));
vi.mock('axios', async importOriginal => {
  const actual = await importOriginal<typeof import('axios')>();
  const instance = actual.default.create();
  return { ...actual, default: { ...actual.default, create: () => instance, testInstance: instance } };
});
const instance = (axios as unknown as { testInstance: ReturnType<typeof axios.create> }).testInstance;
function respond(code: number, msg?: string, blob = false) {
  instance.defaults.adapter = async config => ({ config, headers: { 'content-type': 'application/json' }, status: 200, statusText: 'OK', data: blob ? new Blob([JSON.stringify({ code, msg })]) : { code, msg, data: 'result' } });
}
beforeEach(() => {
  advanceSession(); effects.token = 'admin-session'; vi.clearAllMocks();
  Object.defineProperty(globalThis, 'window', { value: { location: { hash: '' } }, configurable: true });
});
describe('会话响应边界', () => {
  it('只接受成功码0，码1和缺失成功码均拒绝', async () => {
    respond(0); expect(await getRequest('/admin/user/page')).toMatchObject({ code: 0, data: 'result' });
    respond(1); await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    respond(undefined as unknown as number); await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    expect(effects.logout).not.toHaveBeenCalled();
  });
  it.each([30005, 10001, 30010, 30011])('业务码%s反馈原因且保留会话', async code => {
    respond(code, '具体失败原因'); await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    expect(effects.notify).toHaveBeenCalledTimes(1); expect(effects.logout).not.toHaveBeenCalled(); expect(effects.token).toBe('admin-session');
  });
  it.each([30007, 30008, 30012])('终止码%s清理当前会话，并发提示合并', async code => {
    respond(code); await Promise.allSettled([getRequest('/admin/user/page'), getRequest('/admin/merchants/page')]);
    expect(effects.logout).toHaveBeenCalledTimes(1); expect(effects.notify).toHaveBeenCalledTimes(1);
  });
  it('旧请求失效不清理或提示新会话，旧成功数据也不交给调用方', () => {
    let token = 'old'; const notify = vi.fn(); const invalidate = vi.fn();
    const handle = createSessionResponseHandler({ currentToken: () => token, notify, invalidate });
    const snapshot = captureSession(token); token = 'new'; advanceSession();
    expect(handle({ code: 30007 }, snapshot)).toBe(false); expect(handle({ code: 0 }, snapshot)).toBe(false);
    expect(notify).not.toHaveBeenCalled(); expect(invalidate).not.toHaveBeenCalled();
  });
  it('同一令牌重新建立会话后也拒绝旧代次', () => {
    const handle = createSessionResponseHandler({ currentToken: () => 'same', notify: effects.notify, invalidate: effects.logout });
    const snapshot = captureSession('same'); advanceSession();
    expect(handle({ code: 30008 }, snapshot)).toBe(false); expect(effects.logout).not.toHaveBeenCalled();
  });
  it('下载JSON错误复用认证处理而非保存错误文件', async () => {
    respond(30008, '账号已停用', true); await expect(getDownload('/admin/support/file/key/content')).rejects.toBeDefined();
    expect(effects.logout).toHaveBeenCalledTimes(1);
  });
  it('网络失败保持当前账号，GET 与非 GET 请求按写操作风险给出不同提示', async () => {
    instance.defaults.adapter = async config => { throw Object.assign(new Error('Network Error'), { config }); };
    await expect(getRequest('/admin/user/page')).rejects.toThrow('Network Error');
    expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '网络连接失败，请重试' });
    expect(effects.logout).not.toHaveBeenCalled();

    instance.defaults.adapter = async config => { throw Object.assign(new Error('timeout of 10000ms exceeded'), { config }); };
    await expect(getRequest('/admin/user/page')).rejects.toThrow('timeout');
    expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '网络超时，请重试' });

    for (const call of [
      () => postRequest('/admin/pay/accounts/adjustments', { amount: '10.00' }),
      () => putRequest('/admin/vip/activation-records/retry', { id: '1', version: 1 }),
      () => deleteRequest('/admin/demo/1'),
    ]) {
      instance.defaults.adapter = async config => { throw Object.assign(new Error('timeout of 10000ms exceeded'), { config }); };
      await expect(call()).rejects.toThrow('timeout');
      expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
      instance.defaults.adapter = async config => { throw Object.assign(new Error('Network Error'), { config }); };
      await expect(call()).rejects.toThrow('Network Error');
      expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
    }
    expect(effects.logout).not.toHaveBeenCalled();
  });
});
