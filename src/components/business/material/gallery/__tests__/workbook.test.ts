import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Workbook from '../workbook.vue';

const api = vi.hoisted(() => ({
  gallery: { workbook: vi.fn(), downloadWorkbook: vi.fn() },
  category: { workbook: vi.fn(), downloadWorkbook: vi.fn() },
  error: vi.fn(),
}));
vi.mock('/@/api/business/material/gallery/gallery-api', () => ({ galleryApi: api.gallery, galleryCategoryApi: api.category }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table-preview') }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => user.sessionGeneration,
  isCurrentSession: (snapshot: number) => user.sessionGeneration === snapshot,
}));

const user = reactive({
  permissionVersion: 1,
  sessionGeneration: 1,
  permissionsReady: true,
  hasPermission: (key: string) => key === 'material:gallery:query' || key === 'material:galleryCategory:query',
  canViewField: (resource: string, field: string): boolean => !user.denied.has(resource + '.' + field),
  denied: new Set<string>(),
});
const key = { id: '9007199254740999', version: 3 };
const result = {
  data: {
    truncated: true,
    sheets: [
      { title: '原页', columns: ['A', 'C', 'D'], rows: [['第一行\n换行', '<b>', '0'], ['仅首列']], numbers: [2, 6] },
      { title: '另页', columns: ['B'], rows: [['备注']], numbers: [9] },
      { title: '空白', columns: [], rows: [], numbers: [] },
    ],
  },
};
let unmount: (() => void) | undefined;
async function open(category = false, pictureType = 'xlsx') {
  const root = node('root');
  const close = vi.fn();
  const row = reactive({ ...key, picture: true, pictureType });
  const app = renderer.createApp(Workbook, { category, row, onClose: close });
  for (const tag of ['spin', 'button', 'alert', 'tabs', 'tab-pane', 'empty', 'space', 'typography-paragraph']) {
    app.component('a-' + tag, container(tag));
  }
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const find = (name: string) => all(root).find((item) => item.type === name);
  const table = () => find('table-preview')?.props;
  const tab = async (index: string) => {
    find('tabs')!.props['onUpdate:activeKey'](index);
    await settle();
  };
  return { root, row, close, find, table, tab };
}
beforeEach(() => {
  vi.resetAllMocks();
  user.denied.clear();
  api.gallery.workbook.mockResolvedValue(result);
  api.category.workbook.mockResolvedValue(result);
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe('材质附件预览', () => {
  it('保留原件不连续的行列编号、换行和空格位，换表后无前一页残值', async () => {
    const { root, table, tab, find } = await open();
    expect(api.gallery.workbook).toHaveBeenCalledExactlyOnceWith(key);
    expect(api.category.workbook).not.toHaveBeenCalled();
    expect(table()?.columns.map((column: { title: string }) => column.title)).toEqual(['行', 'A', 'C', 'D']);
    expect(table()?.columns[0]).toMatchObject({ fixed: 'left', dataIndex: 'number' });
    expect(table()?.['data-source']).toEqual([
      { number: 2, c0: '第一行\n换行', c1: '<b>', c2: '0' },
      { number: 6, c0: '仅首列', c1: '', c2: '' },
    ]);
    expect(find('alert')?.props.message).toContain('下载原件');
    await tab('1');
    expect(table()?.['data-source']).toEqual([{ number: 9, c0: '备注' }]);
    await tab('2');
    expect(table()).toBeUndefined();
    expect(find('empty')?.props.description).toContain('没有可见内容');
    await click(root, '下载原件');
    expect(api.gallery.downloadWorkbook).toHaveBeenCalledExactlyOnceWith(key);
  });

  it('模板只走分类权限和分类接口，下载失效时同步移除预览与下载入口', async () => {
    user.denied.add('materialGallery.picture');
    api.category.downloadWorkbook.mockRejectedValue(new Error('版本过期'));
    const { root, table, find } = await open(true, 'xls');
    expect(api.category.workbook).toHaveBeenCalledExactlyOnceWith(key);
    expect(api.gallery.workbook).not.toHaveBeenCalled();
    expect(table()).toBeDefined();
    await click(root, '下载分类模板');
    expect(api.category.downloadWorkbook).toHaveBeenCalledExactlyOnceWith(key);
    expect(api.gallery.downloadWorkbook).not.toHaveBeenCalled();
    expect(table()).toBeUndefined();
    expect(find('alert')?.props.message).toContain('权限已变化');
    expect(content(root)).not.toContain('下载分类模板');
    expect(api.error).toHaveBeenCalledOnce();
  });

  it.each(['权限', '会话', '版本', '字段'])('%s变化时立即清空，旧按钮不能下载', async (what) => {
    const { root, table, row, close } = await open();
    const button = all(root).find((n) => n.type === 'button' && content(n).trim() === '下载原件')!;
    if (what === '权限') user.permissionVersion++;
    if (what === '会话') user.sessionGeneration++;
    if (what === '版本') row.version++;
    if (what === '字段') user.denied.add('materialGallery.picture');
    await settle();
    expect(close).toHaveBeenCalledOnce();
    expect(table()).toBeUndefined();
    await button.props.onClick();
    expect(api.gallery.downloadWorkbook).not.toHaveBeenCalled();
  });

  it('撤权后晚到的内容不能在重新授权时重新出现', async () => {
    let finish!: (value: typeof result) => void;
    api.gallery.workbook.mockReturnValue(new Promise<typeof result>((resolve) => { finish = resolve; }));
    const { table, close } = await open();
    user.denied.add('materialGallery.picture');
    user.denied.clear();
    finish(result);
    await settle();
    expect(close).toHaveBeenCalled();
    expect(table()).toBeUndefined();
  });

  it.each(['字段不可见', '图片'])('%s不发工作簿请求', async (reason) => {
    if (reason === '字段不可见') user.denied.add('materialGallery.picture');
    const { close, table } = await open(false, reason === '图片' ? 'png' : 'xlsx');
    expect(close).toHaveBeenCalledOnce();
    expect(table()).toBeUndefined();
    expect(api.gallery.workbook).not.toHaveBeenCalled();
  });
});
