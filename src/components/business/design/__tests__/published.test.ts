import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('同源窗口只接收真实资源的更新版本，不转发或重放其它窗口的通知', async () => {
  let receive!: (event: { data: unknown }) => void;
  const post = vi.fn();
  class Channel {
    set onmessage(fn: typeof receive) { receive = fn; }
    postMessage = post;
  }
  vi.stubGlobal('window', { BroadcastChannel: Channel });
  const { invalidatePublished, published } = await import('../published');
  invalidatePublished('productSize', 5);
  invalidatePublished('productSize', 4);
  expect(post).toHaveBeenCalledExactlyOnceWith({ source: 'productSize', minimum: 6 });
  for (const data of [null, { source: '__proto__', minimum: 8 }, { source: 'productBarcode', minimum: 9 },
    ...[0, -1, 3.5, '9', Infinity, 4].map(minimum => ({ source: 'productSize', minimum }))]) receive({ data });
  expect(published.value).toEqual({ productSize: 6 });
  receive({ data: { source: 'productSize', minimum: 9, rows: [] } });
  expect(published.value).toEqual({ productSize: 9 });
  expect(post).toHaveBeenCalledTimes(1);
});

it('浏览器禁用跨窗口通信时，本窗口仍标记旧布局失效', async () => {
  vi.stubGlobal('window', { BroadcastChannel: class { constructor() { throw new Error('blocked'); } } });
  const { invalidatePublished, published } = await import('../published');
  invalidatePublished('productSize', 0);
  expect(published.value).toEqual({ productSize: 1 });
});

it('目录变动只广播资源、版本和标志，同源窗口去重并只使用本窗口会话', async () => {
  let receive!: (event: { data: unknown }) => void;
  const post = vi.fn();
  const session = { token: 'current-window', loginStamp: 'current-stamp', generation: 2 };
  const sync = vi.fn();
  class Channel {
    set onmessage(fn: typeof receive) { receive = fn; }
    postMessage = post;
  }
  vi.stubGlobal('window', { BroadcastChannel: Channel });
  vi.doMock('/@/lib/session-response', () => ({ captureSession: () => session, isCurrentSession: () => true }));
  vi.doMock('../published-grants', () => ({ schedulePublishedGrants: sync }));
  try {
    const { invalidatePublished, published } = await import('../published');
    invalidatePublished('productColor', 4, true);
    expect(post).toHaveBeenCalledExactlyOnceWith({ source: 'productColor', minimum: 5, catalog: true });
    await vi.dynamicImportSettled();
    expect(sync).toHaveBeenCalledExactlyOnceWith('productColor', 5, session);
    for (const data of [
      { source: 'productColor', minimum: 5, catalog: true },
      { source: 'productColor', minimum: 6, catalog: 'true' },
      { source: 'productBarcode', minimum: 7, catalog: true },
      { source: 'productSize', minimum: 7, catalog: true, token: 'ignored', fields: ['ignored'] },
    ]) receive({ data });
    await vi.dynamicImportSettled();
    expect(sync).toHaveBeenCalledTimes(2);
    expect(sync).toHaveBeenLastCalledWith('productSize', 7, session);
    // 另一个窗口先发来的纯布局版本不代表已取得旧目录变更后的权限。
    receive({ data: { source: 'productSize', minimum: 11 } });
    receive({ data: { source: 'productSize', minimum: 10, catalog: true } });
    receive({ data: { source: 'productSize', minimum: 10, catalog: true } });
    receive({ data: { source: 'productSize', minimum: 9, catalog: true } });
    await vi.dynamicImportSettled();
    expect(published.value.productSize).toBe(11);
    expect(sync).toHaveBeenCalledTimes(3);
    expect(sync).toHaveBeenLastCalledWith('productSize', 10, session);
    expect(post).toHaveBeenCalledTimes(1);
  } finally {
    vi.doUnmock('/@/lib/session-response');
    vi.doUnmock('../published-grants');
  }
});
