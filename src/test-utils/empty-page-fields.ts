import { vi } from 'vitest';

// 旧档案测试默认未发布扩展字段，仅模拟布局读取，仍保留原有业务 API。
export async function emptyPageFields() {
  const api = await vi.importActual<typeof import('/@/lib/axios')>('/@/lib/axios');
  return {
    ...api,
    getRequest: (path: string, ...args: unknown[]) =>
      path.startsWith('/admin/pageFields/') && path.endsWith('/extensions')
        ? Promise.resolve({ data: { fields: [], revision: 1 } })
        : Reflect.apply(api.getRequest, api, [path, ...args]),
  };
}
