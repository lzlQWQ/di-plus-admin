import { readFileSync } from 'node:fs';
import { compileScript, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { defineComponent, h, reactive } from 'vue';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import localKey from '/@/constants/local-storage-key-const';
import { fileApi } from '/@/api/support/file-api';
import { bindModalEscape } from '/@/components/framework/record-panel/modal-escape';
import {
  advanceSession,
  bindTabSession,
  captureSession,
  closeSessionCleanupDialog,
  createSessionResponseHandler,
  getCurrentLoginStamp,
  isCurrentSession,
  isStaleSessionError,
  markSessionCleanupExpired,
  readSaveFailure,
  removeCleanupFailedUserId,
  reportSessionCleanupIncomplete,
  rotateLoginStamp,
  sessionCleanupState,
  unbindTabSession,
} from '../session-response';
import { deleteRequest, getDownload, getRequest, postEncryptRequest, postRequest, putRequest } from '../axios';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const storage = vi.hoisted(() => new Map<string, string>());
const effects = vi.hoisted(() => ({
  notify: vi.fn(),
  logout: vi.fn(),
  revokeSessions: vi.fn(),
  hasDisabledPermission: true,
  boundToken: 'admin-session',
  boundStamp: '',
}));

vi.mock('/@/utils/local-util', () => ({
  localRead: (key: string) => storage.get(key) || '',
  localSave: (key: string, value: string) => storage.set(key, value),
  localRemove: (key: string) => storage.delete(key),
}));
vi.mock('/@/store', () => ({ store: {} }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get getToken() {
      return effects.boundToken;
    },
    get loginStamp() {
      return effects.boundStamp;
    },
    logout: (expectedSnapshot?: { token: string; loginStamp: string }, options?: { preserveCleanupNotice?: boolean }) => {
      effects.logout(expectedSnapshot, options);
      const sharedToken = storage.get(localKey.USER_TOKEN) || '';
      const sharedStamp = storage.get(localKey.LOGIN_STAMP) || '';
      const targetToken = expectedSnapshot ? expectedSnapshot.token : effects.boundToken;
      const targetStamp = expectedSnapshot ? expectedSnapshot.loginStamp : effects.boundStamp;
      const ownsShared = targetToken ? sharedToken === targetToken && sharedStamp === targetStamp : !sharedToken;
      effects.boundToken = '';
      effects.boundStamp = '';
      unbindTabSession();
      advanceSession();
      if (options?.preserveCleanupNotice) {
        markSessionCleanupExpired();
      } else {
        closeSessionCleanupDialog();
      }
      if (ownsShared) {
        storage.delete(localKey.USER_TOKEN);
        storage.delete(localKey.LOGIN_STAMP);
      }
    },
    clearLocalSession: () => {
      effects.boundToken = '';
      effects.boundStamp = '';
      unbindTabSession();
      advanceSession();
      closeSessionCleanupDialog();
    },
    hasPermission: (perm: string) => (perm === 'system:user:disabled' ? effects.hasDisabledPermission : false),
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { error: effects.notify, warning: effects.notify, success: effects.notify },
  Modal: { error: effects.notify, warning: effects.notify },
}));
vi.mock('../encrypt', () => ({
  encryptData: (value: unknown) => JSON.stringify(value),
  decryptData: (value: string) => value,
}));
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  const instance = actual.default.create();
  return { ...actual, default: { ...actual.default, create: () => instance, testInstance: instance } };
});

const instance = (axios as unknown as { testInstance: ReturnType<typeof axios.create> }).testInstance;

function loginAs(token: string) {
  const stamp = rotateLoginStamp();
  storage.set(localKey.USER_TOKEN, token);
  effects.boundToken = token;
  effects.boundStamp = stamp;
  bindTabSession(token, stamp);
  advanceSession();
  closeSessionCleanupDialog();
  return stamp;
}

function respond(code: number, msg?: string, blob = false, data: unknown = 'result') {
  instance.defaults.adapter = async (config) => ({
    config,
    headers: { 'content-type': 'application/json' },
    status: 200,
    statusText: 'OK',
    data: blob ? new Blob([JSON.stringify({ code, msg, data })]) : { code, msg, data },
  });
}

const cleanups: (() => void)[] = [];

afterEach(() => {
  cleanups.splice(0).forEach((dispose) => dispose());
});

beforeEach(() => {
  storage.clear();
  effects.hasDisabledPermission = true;
  loginAs('admin-session');
  vi.clearAllMocks();
  Object.defineProperty(globalThis, 'window', {
    value: {
      location: { hash: '' },
      URL: { createObjectURL: vi.fn(() => 'blob:mock'), revokeObjectURL: vi.fn() },
    },
    configurable: true,
  });
});

function compileAppComponent(mockUserStore: {
  sessionGeneration: number;
  getToken: string;
  hasPermission: (perm: string) => boolean;
}) {
  const appSource = readFileSync(new URL('../../App.vue', import.meta.url), 'utf8');
  const descriptor = parse(appSource).descriptor;
  const compiled = compileScript(descriptor, { id: 'app-session-cleanup', inlineTemplate: true });
  const code = ts.transpileModule(compiled.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const modules: Record<string, unknown> = {
    vue: Vue,
    dayjs: { default: { locale: vi.fn() } },
    '/@/i18n': { messages: { zh_CN: { antdLocale: {}, dayjsLocale: 'zh-cn' } } },
    '/@/store/modules/system/app-config': {
      useAppConfigStore: () => ({ language: 'zh_CN', appearance: 'system', compactFlag: false, borderRadius: 6 }),
    },
    '/@/store/modules/system/spin': { useSpinStore: () => ({ loading: false }) },
    '/@/store/modules/system/user': { useUserStore: () => mockUserStore },
    'ant-design-vue': {
      message: { error: effects.notify, warning: effects.notify, success: effects.notify },
      Popover: defineComponent({ setup: () => () => null }),
      theme: { defaultAlgorithm: {}, darkAlgorithm: {}, compactAlgorithm: {}, useToken: () => ({ token: { colorBgContainer: '#fff' } }) },
    },
    '/@/theme/color': { useBrandTheme: () => Vue.computed(() => ({})) },
    '/@/components/framework/copy-icon/index.vue': { default: defineComponent({ props: ['value'], setup: () => () => h('copy-icon') }) },
    '/@/api/system/user-api': { userApi: { revokeSessions: effects.revokeSessions } },
    '/@/components/framework/record-panel/modal-escape': { bindModalEscape },
    '/@/lib/error-reporter': { errorReporter: { captureError: vi.fn() } },
    '/@/lib/session-response': {
      captureSession,
      closeSessionCleanupDialog,
      isCurrentSession,
      isStaleSessionError,
      removeCleanupFailedUserId,
      sessionCleanupState,
    },
  };
  const exported: { default?: Vue.Component } = {};
  new Function('require', 'exports', code)((name: string) => {
    if (!(name in modules)) throw new Error(`App.vue 测试未配置依赖：${name}`);
    return modules[name];
  }, exported);
  return exported.default!;
}

describe('会话响应边界与清理重试', () => {
  it('主动停止图片候选和内容读取时拒绝原请求，不误报网络故障', async () => {
    for (const path of ['/admin/product/image-search/candidates', '/admin/product/image-search/style/100/200/content']) {
      const controller = new AbortController();
      instance.defaults.adapter = async (config) => {
        controller.abort();
        throw Object.assign(new axios.CanceledError('canceled'), { config });
      };
      await expect(getRequest(path, undefined, { signal: controller.signal })).rejects.toMatchObject({ code: 'ERR_CANCELED' });
      expect(effects.notify).not.toHaveBeenCalled();
    }
  });

  it('有取消错误但没有主动取消的读取仍提示失败，写请求被取消仍须核对结果', async () => {
    instance.defaults.adapter = async (config) => { throw Object.assign(new axios.CanceledError('canceled'), { config }); };
    await expect(getRequest('/admin/user/page', undefined, { signal: new AbortController().signal })).rejects.toMatchObject({ code: 'ERR_CANCELED' });
    expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '网络连接失败，请重试' });
    const controller = new AbortController();
    controller.abort();
    await expect(putRequest('/admin/product/item', {}, { signal: controller.signal })).rejects.toMatchObject({ code: 'ERR_CANCELED' });
    expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
  });

  it('以图检索只汇总明确失效的候选图，主动读取及其他拒绝仍然提示', async () => {
    const path = '/admin/product/image-search/style/100/200/content';
    respond(30002, '图片已失效', true);
    await expect(getRequest(path, undefined, { responseType: 'blob', privateThumbnail: true })).rejects.toMatchObject({ thumbnailMissing: true });
    expect(effects.notify).not.toHaveBeenCalled();
    await expect(getRequest(path, undefined, { responseType: 'blob' })).rejects.toMatchObject({ data: { code: 30002 } });
    respond(30002, '图片不符合读取条件', true);
    await expect(getRequest(path, undefined, { responseType: 'blob', privateThumbnail: true })).rejects.toMatchObject({ data: { code: 30002 } });
    expect(effects.notify).toHaveBeenCalledTimes(2);
  });

  it.each(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'])('缩略图连接中断仅在原图格提示，其他读取仍有全局反馈 %s', async (code) => {
    instance.defaults.adapter = async (config) => { throw Object.assign(new Error('network'), { config, code }); };
    const key = 'private/common/demo.png';
    await expect(fileApi.imageContent(key)).rejects.toMatchObject({ code });
    expect(effects.notify).not.toHaveBeenCalled();
    await expect(getRequest('/admin/support/file/content/' + key, undefined, { responseType: 'blob' })).rejects.toMatchObject({ code });
    await expect(fileApi.download(key)).rejects.toMatchObject({ code });
    await expect(getRequest('/admin/product/image-search/style/100/200/content', undefined, {
      responseType: 'blob', privateThumbnail: true,
    })).rejects.toMatchObject({ code });
    await expect(getRequest('/admin/user/page', undefined, { privateThumbnail: true })).rejects.toMatchObject({ code });
    expect(effects.notify).toHaveBeenCalledTimes(4);
  });

  it.each([403, 500])('缩略图收到 HTTP %i 时仍需统一提示', async (status) => {
    instance.defaults.adapter = async (config) => {
      throw Object.assign(new Error('request'), { config, code: 'ERR_NETWORK', response: { status, data: {} } });
    };
    await expect(fileApi.imageContent('private/common/demo.png')).rejects.toMatchObject({ response: { status } });
    expect(effects.notify).toHaveBeenCalledWith(expect.objectContaining({ key: status === 403 ? 'forbidden' : 'network-error' }));
  });

  it('只有被动缩略图缺原件时局部提示，主动读取及下载保留全局错误', async () => {
    const key = 'private/common/missing.png';
    respond(30002, '文件不存在', true);
    await expect(fileApi.imageContent(key)).rejects.toMatchObject({ thumbnailMissing: true, data: { code: 30002 } });
    expect(effects.notify).not.toHaveBeenCalled();
    await expect(getRequest('/admin/support/file/content/' + key, undefined, { responseType: 'blob' })).rejects.toMatchObject({ data: { code: 30002 } });
    await expect(fileApi.download(key)).rejects.toMatchObject({ data: { code: 30002 } });
    expect(effects.notify).toHaveBeenCalledTimes(2);
  });

  it.each([30002, 30005, 30007, 30010])('缩略图的其他业务错误和安全提醒仍然生效 %i', async (code) => {
    respond(code, '无权访问', true);
    await expect(fileApi.imageContent('private/common/blocked.png')).rejects.toMatchObject({ data: { code } });
    expect(effects.notify).toHaveBeenCalledOnce();
    expect(effects.logout).toHaveBeenCalledTimes(code === 30007 ? 1 : 0);
    if (code === 30007) expect(effects.logout.mock.invocationCallOrder[0]).toBeLessThan(effects.notify.mock.invocationCallOrder[0]);
  });

  it('复制新增及保存联动的数组按查询参数编码，服务端能原样还原', async () => {
    const uris: string[] = [];
    instance.defaults.adapter = async (config) => {
      uris.push(instance.getUri(config));
      return { config, status: 200, statusText: 'OK', headers: { 'content-type': 'application/json' }, data: { code: 0 } };
    };
    const pageActions = JSON.stringify({ revision: 0, copy: true, buttons: ['带入 & 追加'] });
    for (const save of [postRequest, putRequest]) {
      await save('/admin/cooperation/buy', {}, { params: { pageActions } });
    }
    expect(uris).toHaveLength(2);
    for (const uri of uris) {
      expect(uri).not.toContain('[');
      expect(uri).not.toContain(']');
      expect(new URL(uri, 'http://localhost').searchParams.get('pageActions')).toBe(pageActions);
    }
  });

  it('只接受成功码0，码1和缺失成功码均拒绝', async () => {
    respond(0);
    expect(await getRequest('/admin/user/page')).toMatchObject({ code: 0, data: 'result' });
    respond(1);
    await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    respond(undefined as unknown as number);
    await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    expect(effects.logout).not.toHaveBeenCalled();
  });

  it.each([30005, 10001, 30010, 30011])('业务码%s反馈原因且保留会话', async (code) => {
    respond(code, '具体失败原因');
    await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    expect(effects.notify).toHaveBeenCalledTimes(1);
    expect(effects.logout).not.toHaveBeenCalled();
    expect(storage.get(localKey.USER_TOKEN)).toBe('admin-session');
  });

  it.each([30007, 30008, 30012])('终止码%s清理当前会话，并发提示合并', async (code) => {
    respond(code);
    await Promise.allSettled([getRequest('/admin/user/page'), getRequest('/admin/merchants/page')]);
    expect(effects.logout).toHaveBeenCalledTimes(1);
    expect(effects.notify).toHaveBeenCalledTimes(1);
  });

  it('旧请求失效不清理或提示新会话，旧成功数据也不交给调用方', () => {
    let token = 'old';
    const notify = vi.fn();
    const invalidate = vi.fn();
    const handle = createSessionResponseHandler({ currentToken: () => token, notify, invalidate });
    const snapshot = captureSession(token);
    token = 'new';
    advanceSession();
    expect(handle({ code: 30007 }, snapshot)).toBe(false);
    expect(handle({ code: 0 }, snapshot)).toBe(false);
    expect(notify).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('同一令牌重新登录后 loginStamp 变更即拒绝旧请求，不触发清理或提示', () => {
    const handle = createSessionResponseHandler({
      currentToken: () => 'same',
      notify: effects.notify,
      invalidate: effects.logout,
    });
    const snapshot = captureSession('same');
    rotateLoginStamp();
    expect(handle({ code: 30008 }, snapshot)).toBe(false);
    expect(handle({ code: 0 }, snapshot)).toBe(false);
    expect(effects.logout).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();
  });

  it('提交前快照过期（换账号、同令牌重登或退出）立即取消发送，绝不借用新令牌', async () => {
    const adapterSpy = vi.fn(async (config) => ({
      config,
      headers: { 'content-type': 'application/json' },
      status: 200,
      statusText: 'OK',
      data: { code: 0, data: 'ok' },
    }));
    instance.defaults.adapter = adapterSpy;

    // 1. 异步校验前固定快照，校验期间另一标签换账号登录
    const staleBySwitch = captureSession();
    storage.set(localKey.USER_TOKEN, 'new-account-token');
    rotateLoginStamp();
    await expect(putRequest('/admin/user', { id: '1' }, { sessionSnapshot: staleBySwitch })).rejects.toSatisfy(isStaleSessionError);
    expect(adapterSpy).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();

    // 2. 同一令牌重新登录（仅 loginStamp 改变）
    loginAs('same-token');
    const staleByRelogin = captureSession();
    rotateLoginStamp();
    await expect(putRequest('/admin/user', { id: '1' }, { sessionSnapshot: staleByRelogin })).rejects.toSatisfy(isStaleSessionError);
    expect(adapterSpy).not.toHaveBeenCalled();

    // 3. 本标签已清理（未绑定身份），共享存储有其他标签的新令牌时，未传快照的请求也禁止借用新令牌
    effects.boundToken = '';
    effects.boundStamp = '';
    unbindTabSession();
    storage.set(localKey.USER_TOKEN, 'other-tab-token');
    await expect(postRequest('/admin/user', { realName: '张三' })).rejects.toSatisfy(isStaleSessionError);
    expect(adapterSpy).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();
  });

  it('响应在 Blob 异步解码、加密解密或文件下载前切换会话，均静默丢弃且不下载不提示', async () => {
    // 1. Blob 异步 text() 解码期间切换账号
    let releaseText!: (value: string) => void;
    const delayedBlob = new Blob(['{}']);
    vi.spyOn(delayedBlob, 'text').mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          releaseText = resolve;
        })
    );
    instance.defaults.adapter = async (config) => ({
      config,
      headers: { 'content-type': 'application/json' },
      status: 200,
      statusText: 'OK',
      data: delayedBlob,
    });
    const pendingDecode = getRequest('/admin/user/page');
    await settle();
    loginAs('next-user-token');
    releaseText(JSON.stringify({ code: 30007, msg: '旧会话失效' }));
    await expect(pendingDecode).rejects.toSatisfy(isStaleSessionError);
    expect(effects.logout).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();
    expect(storage.get(localKey.USER_TOKEN)).toBe('next-user-token');

    // 2. 加密响应解密期间切换会话（模拟在响应返回阶段切号）
    loginAs('enc-old-token');
    const encSnapshot = captureSession();
    instance.defaults.adapter = async (config) => {
      loginAs('enc-new-token');
      return {
        config,
        headers: { 'content-type': 'application/json' },
        status: 200,
        statusText: 'OK',
        data: { code: 0, dataType: 10, data: JSON.stringify({ secret: 'old' }) },
      };
    };
    await expect(postEncryptRequest('/admin/user/encrypt', { a: 1 }, { sessionSnapshot: encSnapshot })).rejects.toSatisfy(
      isStaleSessionError
    );
    expect(effects.notify).not.toHaveBeenCalled();

    // 3. 文件流下载响应回来后、触发下载前会话已切换，禁止调用 createObjectURL
    loginAs('dl-old-token');
    const dlSnapshot = captureSession();
    instance.defaults.adapter = async (config) => {
      const response = {
        config,
        headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename=test.xlsx' },
        status: 200,
        statusText: 'OK',
        data: new Blob(['excel-bytes']),
      };
      // 响应流返回前切换会话（同一令牌重登）
      rotateLoginStamp();
      return response;
    };
    await expect(getDownload('/admin/support/export', undefined, { sessionSnapshot: dlSnapshot })).rejects.toSatisfy(isStaleSessionError);
    expect(window.URL.createObjectURL).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();
  });

  it('下载JSON错误复用认证处理而非保存错误文件', async () => {
    respond(30008, '账号已停用', true);
    await expect(getDownload('/admin/support/file/key/content')).rejects.toBeDefined();
    expect(effects.logout).toHaveBeenCalledTimes(1);
    expect(window.URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('30004 与非 GET 网络失败统一提示结果未知，30039 保留失败清单且不以普通 error 覆盖已提交事实', async () => {
    respond(30004, '请勿重复提交');
    await expect(putRequest('/admin/role/menu', { roleId: '1' })).rejects.toBeDefined();
    expect(effects.notify).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'request-error' }));
    expect(effects.logout).not.toHaveBeenCalled();

    effects.notify.mockClear();
    respond(30039, '修改已保存，但部分账号清理失败', false, {
      failedUserIds: ['90071992547409901', '90071992547409901', '90071992547409902'],
    });
    let caught: unknown;
    try {
      await putRequest('/admin/role/field-permissions', { roleId: '1', changes: [] });
    } catch (error) {
      caught = error;
    }
    const failure = readSaveFailure(caught);
    expect(failure).toEqual({
      code: 30039,
      msg: '修改已保存，但部分账号清理失败',
      failedUserIds: ['90071992547409901', '90071992547409902'],
    });
    // 30039 不弹普通 error toast，而是打开全局清理失败弹窗
    expect(effects.notify).not.toHaveBeenCalled();
    expect(sessionCleanupState.open).toBe(true);
    expect(sessionCleanupState.mode).toBe('saved');
    expect(sessionCleanupState.failedUserIds).toEqual(['90071992547409901', '90071992547409902']);

    // 调用方补充密码不可取回说明时原地更新同一个弹窗
    reportSessionCleanupIncomplete(failure.failedUserIds, { passwordUnavailable: true, mode: 'saved' });
    expect(sessionCleanupState.passwordUnavailable).toBe(true);
    expect(sessionCleanupState.failedUserIds).toEqual(['90071992547409901', '90071992547409902']);
  });

  it('网络失败保持当前账号，GET 与非 GET 请求按写操作风险给出不同提示', async () => {
    instance.defaults.adapter = async (config) => {
      throw Object.assign(new Error('Network Error'), { config });
    };
    await expect(getRequest('/admin/user/page')).rejects.toThrow('Network Error');
    expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '网络连接失败，请重试' });
    expect(effects.logout).not.toHaveBeenCalled();

    instance.defaults.adapter = async (config) => {
      throw Object.assign(new Error('timeout of 10000ms exceeded'), { config });
    };
    await expect(getRequest('/admin/user/page')).rejects.toThrow('timeout');
    expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '网络超时，请重试' });

    for (const call of [
      () => postRequest('/admin/pay/accounts/adjustments', { amount: '10.00' }),
      () => putRequest('/admin/vip/activation-records/retry', { id: '1', version: 1 }),
      () => deleteRequest('/admin/demo/1'),
    ]) {
      instance.defaults.adapter = async (config) => {
        throw Object.assign(new Error('timeout of 10000ms exceeded'), { config });
      };
      await expect(call()).rejects.toThrow('timeout');
      expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
      instance.defaults.adapter = async (config) => {
        throw Object.assign(new Error('Network Error'), { config });
      };
      await expect(call()).rejects.toThrow('Network Error');
      expect(effects.notify).toHaveBeenLastCalledWith({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
    }
    expect(effects.logout).not.toHaveBeenCalled();
  });

  it('App.vue 按会话序号重建 RouterView，并按权限与结果重试 30039 失败账号而不重发原保存', async () => {
    const mockStore = reactive({
      sessionGeneration: 1,
      getToken: 'admin-session',
      canDisable: false,
      hasPermission(perm: string) {
        return perm === 'system:user:disabled' && this.canDisable;
      },
    });
    const doc = new EventTarget();
    const listen = vi.spyOn(doc, 'addEventListener');
    vi.stubGlobal('document', doc);
    cleanups.push(() => { vi.unstubAllGlobals(); });
    const AppComponent = compileAppComponent(mockStore);
    const mountedViews: number[] = [];
    const unmountedViews: number[] = [];
    let viewId = 0;

    const root = node('root');
    const app = renderer.createApp(AppComponent);
    app.component('a-config-provider', container('a-config-provider'));
    app.component('a-spin', container('a-spin'));
    app.component('a-result', container('a-result'));
    app.component(
      'a-alert',
      defineComponent({
        inheritAttrs: false,
        props: ['message', 'description', 'type'],
        setup:
          (props, { attrs }) =>
          () =>
            h('a-alert', { ...attrs, type: props.type }, [props.message, props.description].filter(Boolean).join(' ')),
      })
    );
    app.component('a-space', container('a-space'));
    app.component('a-button', container('a-button'));
    app.component(
      'a-modal',
      defineComponent({
        inheritAttrs: false,
        props: ['open', 'title'],
        setup:
          (props, { slots, attrs }) =>
          () =>
            props.open ? h('a-modal', { ...attrs, title: props.title }, [...(slots.default?.() || []), ...(slots.footer?.() || [])]) : null,
      })
    );
    app.component(
      'RouterView',
      defineComponent({
        setup() {
          const current = ++viewId;
          mountedViews.push(current);
          Vue.onUnmounted(() => unmountedViews.push(current));
          return () => h('router-view-child', { viewId: current });
        },
      })
    );
    const instanceProxy = app.mount(root) as unknown as { retrySessionCleanup: (id: string) => Promise<void> };
    cleanups.unshift(() => app.unmount());
    const keyboard = () => listen.mock.calls.filter(([name]) => name === 'keydown');
    expect(keyboard()).toHaveLength(1);
    const options = keyboard()[0][2] as AddEventListenerOptions;
    expect(options.capture).toBe(true);
    expect(options.signal?.aborted).toBe(false);
    cleanups.push(() => { expect(options.signal?.aborted).toBe(true); });
    await settle();
    expect(mountedViews).toEqual([1]);

    // 推进会话序号后旧 RouterView 立即卸载重建
    mockStore.sessionGeneration = 2;
    await settle();
    expect(unmountedViews).toEqual([1]);
    expect(mountedViews).toEqual([1, 2]);
    expect(keyboard()).toHaveLength(1);
    expect(options.signal?.aborted).toBe(false);

    // 模拟原保存仅发送一次且返回 30039
    const saveRequests = vi.fn();
    saveRequests();
    reportSessionCleanupIncomplete(['90071992547409901', '90071992547409902'], {
      summary: '修改已保存，部分账号清理未完成',
      passwordUnavailable: true,
      mode: 'saved',
    });
    await settle();
    expect(all(root).some((item) => item.type === 'a-alert')).toBe(true);
    expect(content(root)).not.toContain('90071992547409901');
    expect(content(root)).toContain('无强制下线权限');
    expect(content(root)).toContain('密码无法从清理结果取回');

    // 1. 无权时不发 revokeSessions
    await instanceProxy.retrySessionCleanup('90071992547409901');
    expect(effects.revokeSessions).not.toHaveBeenCalled();

    // 2. 有权时：越界（30005）保留该项
    mockStore.canDisable = true;
    await settle();
    effects.revokeSessions.mockRejectedValueOnce({ data: { code: 30005, msg: '超出管理范围' } });
    await instanceProxy.retrySessionCleanup('90071992547409901');
    expect(effects.revokeSessions).toHaveBeenCalledWith('90071992547409901');
    expect(sessionCleanupState.failedUserIds).toEqual(['90071992547409901', '90071992547409902']);

    // 3. 再次清理失败（30039 mode: 'retry'）：保留所有未完成 ID，不覆盖另一项
    effects.revokeSessions.mockImplementationOnce(async () => {
      reportSessionCleanupIncomplete(['90071992547409901'], { summary: '单次重试仍未完成', mode: 'retry' });
      throw { data: { code: 30039, data: { failedUserIds: ['90071992547409901'] } } };
    });
    await instanceProxy.retrySessionCleanup('90071992547409901');
    expect(sessionCleanupState.mode).toBe('retry');
    expect(sessionCleanupState.failedUserIds).toEqual(['90071992547409901', '90071992547409902']);

    // 4. 重试成功（0）：仅移除所选 ID，原保存次数仍为 1
    effects.revokeSessions.mockResolvedValueOnce({ code: 0, ok: true, data: null });
    await click(root, '重试下线');
    expect(effects.revokeSessions).toHaveBeenLastCalledWith('90071992547409901');
    expect(sessionCleanupState.failedUserIds).toEqual(['90071992547409902']);
    expect(saveRequests).toHaveBeenCalledTimes(1);

    // 5. 本人也下线（后续请求收到 30007）：先保留本次保存结果并标明会话失效，未登录不发重试，不误清新会话
    respond(30007, '登录已失效');
    await expect(getRequest('/admin/user/page')).rejects.toBeDefined();
    expect(sessionCleanupState.open).toBe(true);
    expect(sessionCleanupState.sessionExpired).toBe(true);
    expect(sessionCleanupState.failedUserIds).toEqual(['90071992547409902']);

    mockStore.getToken = '';
    const callsBeforeExpired = effects.revokeSessions.mock.calls.length;
    await instanceProxy.retrySessionCleanup('90071992547409902');
    expect(effects.revokeSessions).toHaveBeenCalledTimes(callsBeforeExpired);

    // 6. 重新登录新会话时自动关闭旧会话的清理清单，不泄漏给新账号
    const stampNew = loginAs('brand-new-session');
    expect(sessionCleanupState.open).toBe(false);
    expect(sessionCleanupState.failedUserIds).toEqual([]);
    expect(storage.get(localKey.USER_TOKEN)).toBe('brand-new-session');
    expect(getCurrentLoginStamp()).toBe(stampNew);
  });
});
