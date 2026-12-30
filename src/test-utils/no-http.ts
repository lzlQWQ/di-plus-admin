import { afterEach, expect } from 'vitest';

// 仅供已逐项模拟业务 API 的组件测试显式引入，禁止关联展示组件意外访问真实服务。
let calls = 0;
function unexpectedRequest(): never {
  calls += 1;
  throw new Error('测试未声明该 HTTP 请求');
}

afterEach(() => {
  // 组件可能按业务规则捕获网络错误，仍须让发生意外请求的用例失败。
  const total = calls;
  calls = 0;
  expect(total, '检测到未模拟的 HTTP 请求').toBe(0);
});

export {
  unexpectedRequest as request,
  unexpectedRequest as getRequest,
  unexpectedRequest as postRequest,
  unexpectedRequest as putRequest,
  unexpectedRequest as deleteRequest,
  unexpectedRequest as postEncryptRequest,
  unexpectedRequest as putEncryptRequest,
  unexpectedRequest as getDownload,
  unexpectedRequest as postDownload,
};
