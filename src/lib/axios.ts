import { message, Modal } from 'ant-design-vue';
import axios from 'axios';
import { h } from 'vue';
import { localRead } from '/@/utils/local-util';
import { useUserStore } from '/@/store/modules/system/user';
import { store } from '/@/store';
import { decryptData, encryptData } from './encrypt';
import { captureSession, createSessionResponseHandler, isCurrentSession, type SessionSnapshot } from './session-response';
import { DATA_TYPE_ENUM } from '../constants/common-const';
import LocalStorageKeyConst from '/@/constants/local-storage-key-const';

const TOKEN_HEADER = 'Authorization';
const currentToken = () => localRead(LocalStorageKeyConst.USER_TOKEN) || '';
const httpClient = axios.create({ baseURL: import.meta.env.VITE_APP_API_URL });
function buildErrorMessageContent(text = '') {
  return h('span', text.split('|#|').map((item, index) => h('span', { key: index, style: { display: 'block' } }, item)));
}
const handleEnvelope = createSessionResponseHandler({
  currentToken,
  invalidate: () => {
    useUserStore(store).logout();
    window.location.hash = '#/login';
  },
  notify: (kind, text) => {
    if (kind === 'session') Modal.error({ title: '登录提醒', content: buildErrorMessageContent(text) });
    else if (kind === 'warning') Modal.warning({ title: '安全提醒', content: buildErrorMessageContent(text) });
    else message.error({ key: 'request-error', content: buildErrorMessageContent(text) });
  },
});
type SessionConfig = { sessionSnapshot?: SessionSnapshot };
httpClient.interceptors.request.use(config => {
  const token = currentToken();
  (config as typeof config & SessionConfig).sessionSnapshot = captureSession(token);
  if (token) config.headers[TOKEN_HEADER] = 'Bearer ' + token;
  else delete config.headers[TOKEN_HEADER];
  return config;
});
httpClient.interceptors.response.use(async response => {
  const snapshot = (response.config as SessionConfig).sessionSnapshot!;
  if (!isCurrentSession(snapshot, currentToken())) return Promise.reject(response);
  const contentType = response.headers['content-type'] || '';
  if (!contentType.includes('application/json')) return response;
  const body = response.data instanceof Blob ? JSON.parse(await response.data.text()) : response.data;
  if (body.dataType === DATA_TYPE_ENUM.ENCRYPT.value) {
    body.encryptData = body.data;
    body.data = JSON.parse(decryptData(body.data));
  }
  if (!handleEnvelope(body, snapshot)) return Promise.reject({ ...response, data: body });
  return body;
}, error => {
  const snapshot = (error.config as SessionConfig | undefined)?.sessionSnapshot;
  if (!snapshot || isCurrentSession(snapshot, currentToken())) {
    const method = (error.config?.method || 'get').toLowerCase();
    const text = error.message || '';
    const content = method !== 'get'
      ? '请求结果未知，请刷新核对后再操作'
      : text.includes('timeout')
      ? '网络超时，请重试'
      : '网络连接失败，请重试';
    message.error({ key: 'network-error', content });
  }
  return Promise.reject(error);
});

export const request = (config) => httpClient.request(config);
export const getRequest = (url, params?) => request({ url, method: 'get', params, paramsSerializer: serializeParams });
export const postRequest = (url, data?) => request({ url, method: 'post', data });
export const putRequest = (url, data?) => request({ url, method: 'put', data });
export const deleteRequest = (url, data?, params?) => request({ url, method: 'delete', data, params, paramsSerializer: serializeParams });
export const postEncryptRequest = (url, data?) => postRequest(url, { encryptData: encryptData(data) });
export const putEncryptRequest = (url, data?) => putRequest(url, { encryptData: encryptData(data) });
export const postDownload = (url, data?) => request({ url, method: 'post', data, responseType: 'blob' }).then(handleDownloadData);
export const getDownload = (url, params?) => request({ url, method: 'get', params, paramsSerializer: serializeParams, responseType: 'blob' }).then(handleDownloadData);
function handleDownloadData(response) {
  const contentType = response.headers['content-type'];
  const disposition = response.headers['content-disposition'] || '';
  const filename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || disposition.match(/filename="?([^";]+)/i)?.[1] || '下载文件';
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
function serializeParams(params) {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach(item => search.append(key, String(item)));
    else search.append(key, String(value));
  });
  return search.toString();
}
