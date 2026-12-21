import { describe, expect, it, vi } from 'vitest';
import { errorReporter } from '../error-reporter';

describe('异常诊断脱敏', () => {
  it('保留名称、业务码和状态，排除请求及表单内容', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    errorReporter.captureError({
      name: 'AxiosError', code: 'ERR_REQUEST', response: { status: 403, data: { phone: '测试手机号' } },
      data: { code: 30005 }, config: { headers: { Authorization: '测试令牌' } }, form: { password: '测试口令' },
    });
    expect(log).toHaveBeenCalledExactlyOnceWith('请求或页面操作失败', { name: 'AxiosError', code: 30005, status: 403 });
  });

  it('缺省诊断字段仍可记录', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    errorReporter.captureError(undefined);
    expect(log).toHaveBeenCalledExactlyOnceWith('请求或页面操作失败', { name: undefined, code: undefined, status: undefined });
  });
});
