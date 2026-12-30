import { applyPageSettings } from '/@/constants/common-const';
import { pendingReads } from './pending-read';
import { message, Modal } from 'ant-design-vue';
import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { h } from 'vue';
import { localRead } from '/@/utils/local-util';
import { useUserStore } from '/@/store/modules/system/user';
import { store } from '/@/store';
import { decryptData, encryptData } from './encrypt';
import {
  createSessionResponseHandler,
  createStaleSessionError,
  getBoundTabSession,
  getCurrentLoginStamp,
  getSessionGeneration,
  isStaleSessionError,
  reportSessionCleanupIncomplete,
  type SessionSnapshot,
} from './session-response';
import { DATA_TYPE_ENUM } from '../constants/common-const';
import LocalStorageKeyConst from '/@/constants/local-storage-key-const';

const TOKEN_HEADER = 'Authorization';
const currentSharedToken = () => localRead(LocalStorageKeyConst.USER_TOKEN) || '';
const httpClient = axios.create({ baseURL: import.meta.env.VITE_APP_API_URL });

export type SessionMode = 'authenticated' | 'anonymous' | 'bootstrap';
export interface SessionRequestConfig extends AxiosRequestConfig {
  sessionSnapshot?: SessionSnapshot;
  sessionMode?: SessionMode;
  backgroundProbe?: boolean;
  privateThumbnail?: boolean;
}

function buildErrorMessageContent(text = '') {
  return h('span', text.split('|#|').map((item, index) => h('span', { key: index, style: { display: 'block' } }, item)));
}

function getActiveTabBinding(): { token: string; loginStamp: string; active: boolean } {
  const bound = getBoundTabSession();
  if (bound.active) {
    return bound;
  }
  const userStore = useUserStore(store) as { getToken?: string; loginStamp?: string };
  if (typeof userStore?.getToken === 'string' && userStore.getToken) {
    return {
      token: userStore.getToken,
      loginStamp: typeof userStore.loginStamp === 'string' ? userStore.loginStamp : getCurrentLoginStamp(),
      active: true,
    };
  }
  return { token: '', loginStamp: '', active: false };
}

function isSnapshotValidForMode(snapshot: SessionSnapshot, mode: SessionMode): boolean {
  if (snapshot.generation !== getSessionGeneration()) return false;
  const sharedStamp = getCurrentLoginStamp();
  if (snapshot.loginStamp !== sharedStamp) return false;
  if (mode === 'anonymous') {
    return true;
  }
  const sharedToken = currentSharedToken();
  if (mode === 'bootstrap') {
    return Boolean(snapshot.token) && snapshot.token === sharedToken;
  }
  const binding = getActiveTabBinding();
  if (!binding.active) {
    return !snapshot.token && !sharedToken;
  }
  return (
    snapshot.token === binding.token &&
    snapshot.loginStamp === binding.loginStamp &&
    snapshot.token === sharedToken
  );
}

function isCleanupRetryConfig(config?: SessionRequestConfig): boolean {
  const method = (config?.method || 'get').toLowerCase();
  const url = String(config?.url || '');
  return method === 'delete' && url.endsWith('/admin/user/sessions');
}

let pendingInvalidateSnapshot: SessionSnapshot | undefined;
let pendingCleanupRetry = false;

const handleEnvelope = createSessionResponseHandler({
  currentToken: () => {
    if (pendingInvalidateSnapshot && !getActiveTabBinding().active) {
      return currentSharedToken();
    }
    const binding = getActiveTabBinding();
    const shared = currentSharedToken();
    if (!binding.active) return shared;
    return binding.token === shared ? binding.token : '';
  },
  invalidate: () => {
    const userStore = useUserStore(store) as {
      logout: (snapshot?: SessionSnapshot, options?: { preserveCleanupNotice?: boolean }) => void;
    };
    userStore.logout(pendingInvalidateSnapshot, { preserveCleanupNotice: true });
    window.location.hash = '#/login';
  },
  notify: (kind, text) => {
    if (kind === 'session') Modal.error({ title: '登录提醒', content: buildErrorMessageContent(text) });
    else if (kind === 'warning') Modal.warning({ title: '安全提醒', content: buildErrorMessageContent(text) });
    else message.error({ key: 'request-error', content: buildErrorMessageContent(text) });
  },
  onCleanupIncomplete: (failedUserIds, msg) => {
    reportSessionCleanupIncomplete(failedUserIds, {
      summary: msg,
      mode: pendingCleanupRetry ? 'retry' : 'saved',
    });
  },
});

httpClient.interceptors.request.use((rawConfig) => {
  const config = rawConfig as typeof rawConfig & SessionRequestConfig;
  const mode: SessionMode = config.sessionMode || 'authenticated';
  const sharedToken = currentSharedToken();
  const sharedStamp = getCurrentLoginStamp();

  if (mode === 'anonymous') {
    const snapshot = config.sessionSnapshot || {
      token: '',
      generation: getSessionGeneration(),
      loginStamp: sharedStamp,
    };
    if (!isSnapshotValidForMode(snapshot, 'anonymous')) {
      return Promise.reject(createStaleSessionError());
    }
    config.sessionSnapshot = snapshot;
    delete config.headers[TOKEN_HEADER];
    return config;
  }

  if (mode === 'bootstrap') {
    const snapshot = config.sessionSnapshot || {
      token: sharedToken,
      generation: getSessionGeneration(),
      loginStamp: sharedStamp,
    };
    if (!isSnapshotValidForMode(snapshot, 'bootstrap')) {
      return Promise.reject(createStaleSessionError());
    }
    config.sessionSnapshot = snapshot;
    config.headers[TOKEN_HEADER] = 'Bearer ' + snapshot.token;
    return config;
  }

  const binding = getActiveTabBinding();
  if (config.sessionSnapshot) {
    const snapshot = config.sessionSnapshot;
    if (!isSnapshotValidForMode(snapshot, 'authenticated')) {
      return Promise.reject(createStaleSessionError());
    }
    if (snapshot.token) {
      config.headers[TOKEN_HEADER] = 'Bearer ' + snapshot.token;
    } else {
      delete config.headers[TOKEN_HEADER];
    }
    return config;
  }

  if (binding.active) {
    const snapshot: SessionSnapshot = {
      token: binding.token,
      generation: getSessionGeneration(),
      loginStamp: binding.loginStamp,
    };
    if (!isSnapshotValidForMode(snapshot, 'authenticated')) {
      return Promise.reject(createStaleSessionError());
    }
    config.sessionSnapshot = snapshot;
    config.headers[TOKEN_HEADER] = 'Bearer ' + snapshot.token;
    return config;
  }

  if (sharedToken) {
    // 本标签未绑定身份或已清理时，禁止借用跨标签共享存储中的新令牌
    return Promise.reject(createStaleSessionError());
  }

  config.sessionSnapshot = {
    token: '',
    generation: getSessionGeneration(),
    loginStamp: sharedStamp,
  };
  delete config.headers[TOKEN_HEADER];
  return config;
});

httpClient.interceptors.response.use(
  async (response) => {
    const config = response.config as SessionRequestConfig;
    const mode: SessionMode = config.sessionMode || 'authenticated';
    const snapshot = config.sessionSnapshot!;
    if (!isSnapshotValidForMode(snapshot, mode)) {
      return Promise.reject(createStaleSessionError());
    }
    const settings = response.headers['x-page-settings'];
    if (settings) {
      try { applyPageSettings(JSON.parse(settings)); } catch { /* 保留最近一次合法的设置。 */ }
    }
    const contentType = response.headers['content-type'] || '';
    if (!contentType.includes('application/json')) return response;
    const body = response.data instanceof Blob ? JSON.parse(await response.data.text()) : response.data;
    if (!isSnapshotValidForMode(snapshot, mode)) {
      return Promise.reject(createStaleSessionError());
    }
    if (body.dataType === DATA_TYPE_ENUM.ENCRYPT.value) {
      body.encryptData = body.data;
      body.data = JSON.parse(decryptData(body.data) ?? 'null');
      if (!isSnapshotValidForMode(snapshot, mode)) {
        return Promise.reject(createStaleSessionError());
      }
    }
    if (mode === 'anonymous') {
      if (body.code === 0) {
        return body;
      }
      if (body.code === 30010 || body.code === 30011) {
        Modal.warning({
          title: '安全提醒',
          content: buildErrorMessageContent(body.msg || (body.code === 30010 ? '账号已锁定，请稍后重试' : '登录失败次数提醒')),
        });
      } else {
        message.error({
          key: 'request-error',
          content: buildErrorMessageContent(body.msg || '请求失败，请稍后重试'),
        });
      }
      return Promise.reject({ ...response, data: body });
    }
    // 缩略图和批量以图检索各自提示缺图。主动下载、权限变化及其他错误仍统一处理。
    if (
      mode === 'authenticated' && config.privateThumbnail === true && config.method === 'get' &&
      config.responseType === 'blob' && body.code === 30002 &&
      ((config.url?.startsWith('/admin/support/file/content/private/common/') && body.msg === '文件不存在') ||
        (body.msg === '图片已失效' && /^\/admin\/product\/image-search\/(style|color|pattern|paper|fabric|accessory)\/\d+\/\d+\/content$/.test(config.url ?? '')))
    ) {
      return Promise.reject({ ...response, data: body, thumbnailMissing: true });
    }
    pendingInvalidateSnapshot = snapshot;
    pendingCleanupRetry = isCleanupRetryConfig(config);
    try {
      if (!handleEnvelope(body, snapshot)) {
        return Promise.reject({ ...response, data: body });
      }
    } finally {
      pendingInvalidateSnapshot = undefined;
      pendingCleanupRetry = false;
    }
    return body;
  },
  (error) => {
    if (isStaleSessionError(error)) {
      return Promise.reject(error);
    }
    const config = error?.config as SessionRequestConfig | undefined;
    // 用户主动停止读取（如以图检索）仍要拒绝原 Promise。写请求即使取消也须提醒核对结果。
    if (config?.method?.toLowerCase() === 'get' && config.signal?.aborted && axios.isCancel(error)) {
      return Promise.reject(error);
    }
    const snapshot = config?.sessionSnapshot;
    const mode: SessionMode = config?.sessionMode || 'authenticated';
    if (!config?.backgroundProbe && (!snapshot || isSnapshotValidForMode(snapshot, mode))) {
      if (error?.response?.status === 403) {
        const body = error.response.data;
        if (body?.code === 403 && body?.data?.options) applyPageSettings(body.data);
        message.error({ key: 'forbidden', content: body?.msg || '无权执行该操作' });
        return Promise.reject(error);
      }
      const method = (config?.method || 'get').toLowerCase();
      // 只有后台缩略图断网时由图片格提示重试。请求继续拒绝，主动下载和服务端拒绝仍在此提示。
      if (
        mode === 'authenticated' && method === 'get' && config?.privateThumbnail === true &&
        config.responseType === 'blob' && config.url?.startsWith('/admin/support/file/content/private/common/') &&
        !error?.response && ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error?.code)
      ) {
        return Promise.reject(error);
      }
      const text = error?.message || '';
      const content =
        method !== 'get'
          ? '请求结果未知，请刷新核对后再操作'
          : text.includes('timeout')
            ? '网络超时，请重试'
            : '网络连接失败，请重试';
      message.error({ key: 'network-error', content });
    }
    return Promise.reject(error);
  }
);

const formReads = pendingReads<AxiosResponse>();
const sharedRead = /^\/admin\/(?:user\/options|department\/tree|menu\/tree|support\/tableColumn\/\d+|basic\/(?:company|currency)\/options|sales\/order\/skuId\/options|pageFields\/[a-zA-Z0-9]+\/extensions)$/;

export const request = (config: SessionRequestConfig) => {
  // 写入开始和结束时均切断复用，保存后刷新不能拿到保存前发出的请求。
  const write = config.method && config.method.toLowerCase() !== 'get';
  if (write) formReads.clear();
  // 复制和按钮联动附带 JSON 数组。Axios 默认保留方括号，Tomcat 会在进入控制器前拒绝请求。
  const result = typeof config.params?.pageActions === 'string' && !config.paramsSerializer
    ? httpClient.request({ ...config, paramsSerializer: serializeParams })
    : httpClient.request(config);
  return write ? result.finally(formReads.clear) : result;
};
export const getRequest = (url: string, params?: unknown, config?: SessionRequestConfig) => {
  const load = () => request({ ...config, url, method: 'get', params, paramsSerializer: serializeParams });
  if (config || !sharedRead.test(url)) return load();
  const binding = getActiveTabBinding();
  if (!binding.active) return load();
  const snapshot = { token: binding.token, loginStamp: binding.loginStamp, generation: getSessionGeneration() };
  const user = useUserStore(store);
  const version = user.permissionVersion;
  const fields = user.fieldPermissionMap;
  const current = () => isSnapshotValidForMode(snapshot, 'authenticated') &&
    user.permissionVersion === version && user.fieldPermissionMap === fields;
  const key = url + '?' + serializeParams(params as Record<string, unknown> | undefined);
  return formReads.read(key, current, load);
};
export const postRequest = (url: string, data?: unknown, config?: SessionRequestConfig) =>
  request({ ...config, url, method: 'post', data });
export const putRequest = (url: string, data?: unknown, config?: SessionRequestConfig) =>
  request({ ...config, url, method: 'put', data });
export const deleteRequest = (url: string, data?: unknown, params?: unknown, config?: SessionRequestConfig) =>
  request({ ...config, url, method: 'delete', data, params, paramsSerializer: serializeParams });
export const postEncryptRequest = (url: string, data?: unknown, config?: SessionRequestConfig) =>
  postRequest(url, { encryptData: encryptData(data) }, config);
export const putEncryptRequest = (url: string, data?: unknown, config?: SessionRequestConfig) =>
  putRequest(url, { encryptData: encryptData(data) }, config);
export const postDownload = (url: string, data?: unknown, config?: SessionRequestConfig) =>
  request({ ...config, url, method: 'post', data, responseType: 'blob' }).then(handleDownloadData);
export const getDownload = (url: string, params?: unknown, config?: SessionRequestConfig) =>
  request({ ...config, url, method: 'get', params, paramsSerializer: serializeParams, responseType: 'blob' }).then(handleDownloadData);

function handleDownloadData(response: AxiosResponse) {
  const config = response?.config as SessionRequestConfig | undefined;
  const snapshot = config?.sessionSnapshot;
  const mode: SessionMode = config?.sessionMode || 'authenticated';
  if (snapshot && !isSnapshotValidForMode(snapshot, mode)) {
    return Promise.reject(createStaleSessionError());
  }
  const contentType = response.headers['content-type'];
  const disposition = response.headers['content-disposition'] || '';
  const filename =
    disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || disposition.match(/filename="?([^";]+)/i)?.[1] || '下载文件';
  const url = window.URL.createObjectURL(new Blob([response.data], { type: contentType }));
  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = url;
  link.download = decodeURIComponent(filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

function serializeParams(params?: Record<string, unknown>) {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (key === 'headerFilters' && Array.isArray(value)) {
      value.forEach((filter, index) => {
        search.append(`headerFilters[${index}].field`, filter.field);
        search.append(`headerFilters[${index}].value`, filter.value);
      });
    } else if (key === 'headerSort' && typeof value === 'object') {
      const sort = value as { field: string; asc: boolean };
      search.append('headerSort.field', sort.field);
      search.append('headerSort.asc', String(sort.asc));
    } else if (Array.isArray(value)) value.forEach((item) => search.append(key, String(item)));
    else search.append(key, String(value));
  });
  return search.toString();
}
