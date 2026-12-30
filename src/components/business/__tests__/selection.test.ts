/** 列表操作应以勾选项为准，双击仍打开命中的记录。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, type Component } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Contract from '../contract/list.vue';
import Delivery from '../delivery/list.vue';
import Attendance from '/@/views/business/attendance/record/list.vue';
import Company from '/@/views/business/basic/company/list.vue';
import Country from '/@/views/business/basic/country/list.vue';
import Currency from '/@/views/business/basic/currency/list.vue';
import Category from '/@/views/business/material/category/list.vue';
import Conversion from '/@/views/business/material/conversion/list.vue';
import Material from '/@/views/business/material/item/list.vue';
import { materialMergeIssue } from '/@/views/business/material/item/components/merge-selection';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  show: vi.fn(),
  quote: vi.fn(),
  hook: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  destroy: vi.fn(),
  error: vi.fn(),
  denied: new Set<string>(),
  session: 1,
}));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put, deleteRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => api.session,
  isCurrentSession: (value: number) => value === api.session,
  isStaleSessionError: () => false,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (permission: string) => !api.denied.has(permission),
    canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
    canEditField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: api.push }) }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ columns: ref([]), filters: ref({}), activeCount: ref(0), searchable: ref([]) }),
}));
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));
vi.mock('/@/components/business/product/category-tree-select/sidebar', () => ({ useCategorySidebar: () => ref(false) }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: {
    setup(_props: unknown, { expose }: { expose: (props: object) => void }) {
      expose({
        detail(id: string, open: () => unknown) {
          api.hook(id);
          return open();
        },
      });
      return () => null;
    },
  },
}));
function editor(showModal = api.show) {
  return {
    setup(_props: unknown, { expose }: { expose: (props: object) => void }) {
      expose({ showModal, open: false, loading: false, saving: false, requestClose: async () => true });
      return () => null;
    },
  };
}
vi.mock('/@/components/business/contract/form.vue', () => ({ default: editor() }));
vi.mock('/@/components/business/delivery/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/attendance/record/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/basic/company/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/basic/country/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/basic/currency/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/material/category/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/material/conversion/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/material/item/form.vue', () => ({ default: editor() }));
vi.mock('/@/views/business/basic/freight/components/freight-quote.vue', () => ({ default: editor(api.quote) }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/archive-import.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/srm/directory/components/category-select.vue', () => ({ default: () => null }));

const [a, b, c] = ['A', 'B', 'C'].map((code, index) => ({
  id: '900719925474099' + (5 + index),
  version: index + 5,
  name: code + '名称',
  number: code + '编号',
  code,
  disabledFlag: false,
  approvedFlag: false,
  approved: false,
  defaultFlag: false,
  status: 'PENDING',
}));
const version = ({ id, version }: typeof a) => ({ id, version });
let unmount: () => void;
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  api.denied.clear();
  api.session++;
  api.confirm.mockReturnValue({ destroy: api.destroy });
  api.post.mockResolvedValue({ data: [{ ...b, ready: true }] });
  api.get.mockImplementation(async (path: string) => {
    const list = [a, b, c].map((row) => ({ ...row }));
    return { data: path.endsWith('/page') ? { list, total: list.length } : list.find((row) => path.endsWith('/' + row.id)) || list };
  });
});
afterEach(() => {
  unmount?.();
  vi.unstubAllGlobals();
  expect(api.error).not.toHaveBeenCalled();
});
async function mount(page: Component, resource?: string) {
  const root = node('root');
  const app = renderer.createApp(page, resource ? { resource } : {});
  unmount = () => app.unmount();
  app.directive('privilege', {});
  for (const icon of ['PlusOutlined', 'ReloadOutlined', 'SearchOutlined']) app.component(icon, () => null);
  const controls = 'alert button card checkbox checkbox-group date-picker empty form form-item input modal pagination radio radio-group range-picker result row select space spin tag';
  for (const tag of (controls + ' typography-text list-item list descriptions-item descriptions textarea').split(' ')) {
    app.component('a-' + tag, container(tag));
  }
  app.mount(root);
  await settle();
  const table = () => all(root).find((n) => n.type === 'table')!.props;
  const check = async (...rows: (typeof a)[]) => {
    table().rowSelection.onChange(rows.map((row) => row.id));
    await settle();
  };
  const focus = async (row: typeof a, double = false) => {
    const source = table()['data-source'] ?? table().dataSource;
    const handlers = table().customRow(source.find((item: typeof a) => item.id === row.id));
    if (double) handlers.onDblclick({});
    else handlers.onClick({ detail: 1 });
    await settle();
  };
  const disabled = (text: string) => all(root).find((n) => n.props.onClick && content(n).trim() === text)!.props.disabled;
  return { root, check, focus, disabled, table };
}

describe('列表工具栏的操作对象', () => {
  it.each([
    ['框架协议', Contract, 'basicAgreement'],
    ['运价', Delivery, 'basicFreight'],
    ['考勤', Attendance],
    ['公司', Company],
    ['国家', Country],
    ['币种', Currency],
    ['物料分类', Category],
    ['换算', Conversion],
    ['面料', Material],
  ] as [string, Component, string?][])('%s 按勾选、定位和显式行打开详情', async (_name, page, resource) => {
    const { root, check, focus, disabled } = await mount(page, resource);
    expect(disabled('详情')).toBe(true);
    await check(b);
    await click(root, '详情');
    expect(api.show.mock.calls.at(-1)?.[0]?.id).toBe(b.id);
    await focus(a);
    await check(b);
    await click(root, '详情');
    expect(api.show).toHaveBeenCalledTimes(2);
    expect(api.show.mock.calls.at(-1)?.[0]?.id).toBe(b.id);
    if (page !== Contract && page !== Attendance && page !== Material) expect(api.hook).toHaveBeenLastCalledWith(b.id);
    await check();
    await focus(a);
    await click(root, '详情');
    expect(api.show.mock.calls.at(-1)?.[0]?.id).toBe(a.id);
    await check(a, b);
    expect(disabled('详情')).toBe(true);
    await focus(c, true);
    expect(api.show.mock.calls.at(-1)?.[0]?.id).toBe(c.id);
  });
  it.each([
    ['框架协议', Contract, 'basicAgreement', '审核', '/admin/basic/agreement/approve'],
    ['运价', Delivery, 'basicFreight', '审核', '/admin/basic/freight/approval'],
    ['默认地址', Delivery, 'basicDeliveryAddress', '设为默认', '/admin/basic/delivery-address/default'],
  ] as [string, Component, string, string, string][])('%s 确认展示所勾的 B，仅提交 B 原版本', async (_name, page, resource, label, path) => {
    const { root, check, focus } = await mount(page, resource);
    await focus(a);
    await check(b);
    await click(root, label);
    const confirmation = api.confirm.mock.calls[0][0];
    expect(confirmation.title + confirmation.content).toContain(b.name);
    expect(confirmation.title + confirmation.content).not.toContain(a.name);
    await confirmation.onOk();
    expect(api.put).toHaveBeenCalledExactlyOnceWith(path, version(b));
  });
  it.each(['选择', '会话', '权限', '版本'])('协议审核确认中更换%s，旧确认不提交', async (kind) => {
    const { root, check, focus, table } = await mount(Contract, 'basicAgreement');
    await focus(a);
    await check(b);
    await click(root, '审核');
    const confirmation = api.confirm.mock.calls[0][0];
    if (kind === '会话') api.session++;
    else if (kind === '权限') api.denied.add('basic:agreement:approve');
    else if (kind === '版本') (table()['data-source'] ?? table().dataSource)[1].version++;
    else await check(c);
    await confirmation.onOk();
    expect(api.put).not.toHaveBeenCalled();
  });
  it('批量审核考勤仅提交勾选的 B 与 C', async () => {
    const { root, check, focus } = await mount(Attendance);
    await focus(a);
    await check(b, c);
    await click(root, '审核');
    const confirmation = api.confirm.mock.calls[0][0];
    expect(confirmation.title).toContain('2 条');
    await confirmation.onOk();
    expect(api.put).toHaveBeenCalledExactlyOnceWith('/admin/attendance/record/approval', { items: [version(b), version(c)] });
  });
  it('国家新增下级与上移均针对勾选项', async () => {
    const { root, check, focus } = await mount(Country);
    await focus(a);
    await check(b);
    await click(root, '新增下级');
    expect(api.show).toHaveBeenCalledExactlyOnceWith(undefined, { parentId: b.id });
    await focus(a);
    await check(b);
    await click(root, '上移');
    expect(api.put).toHaveBeenCalledExactlyOnceWith('/admin/basic/country/position', { ...version(b), direction: 'up' });
  });
  it.each([
    ['共享公司', 'basicContractParty', 'share'],
    ['复制新增', 'basicAgreement', 'copy'],
  ])('%s 仅使用勾选的合同资料', async (label, resource, mode) => {
    const { root, check, focus } = await mount(Contract, resource);
    await focus(a);
    await check(b);
    await click(root, label);
    expect(api.show).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(version(b)), mode);
  });
  it('匹配和历史运价对准勾选行', async () => {
    const { root, check, focus } = await mount(Delivery, 'basicFreight');
    await focus(a);
    await check(b);
    await click(root, '匹配运价');
    await click(root, '历史运价');
    expect(api.quote).toHaveBeenNthCalledWith(1, expect.objectContaining(version(b)), false);
    expect(api.quote).toHaveBeenNthCalledWith(2, expect.objectContaining(version(b)), true);
  });
  it.each([
    ['运价', Delivery, 'basicFreight'],
    ['公司', Company],
    ['国家', Country],
    ['币种', Currency],
    ['面料', Material],
  ] as [string, Component, string?][])('%s 变更记录沿用完整主键，多选禁止跳转', async (_name, page, resource) => {
    const { root, check, focus, disabled } = await mount(page, resource);
    await focus(a);
    await check(b);
    await click(root, '变更记录');
    expect(api.push).toHaveBeenCalledExactlyOnceWith({
      path: '/support/data-change-log/list',
      query: expect.objectContaining({ targetDataId: b.id }),
    });
    await check(a, b);
    expect(disabled('变更记录')).toBe(true);
  });
  it.each([true, false])('地址复制读取勾选项，不接受迟到版本（版本已变 %s）', async (stale) => {
    const { root, check, focus } = await mount(Delivery, 'basicDeliveryAddress');
    await focus(a);
    await check(b);
    if (stale) api.get.mockResolvedValueOnce({ data: { ...b, version: b.version + 1 } });
    await click(root, '复制新增');
    expect(api.get).toHaveBeenCalledWith('/admin/basic/delivery-address/' + b.id);
    if (stale) expect(api.show).not.toHaveBeenCalled();
    else expect(api.show).toHaveBeenCalledExactlyOnceWith(undefined, expect.objectContaining({ name: b.name }), false, false, true);
  });
  it('新增汇率期间沿用所勾选的币种', async () => {
    const { root, check, focus } = await mount(Currency);
    await focus(a);
    await check(b);
    await click(root, '新增汇率期间');
    expect(api.show).toHaveBeenCalledExactlyOnceWith(undefined, expect.objectContaining({ code: b.code, name: b.name }));
  });
  it.each([true, false])('汇率只复制已预览记录（预览后改选 %s）', async (changed) => {
    const { root, check, focus } = await mount(Currency);
    await focus(a);
    await check(b);
    await click(root, '复制到当月');
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/admin/basic/currency/month', [version(b)], { params: { preview: true } });
    if (changed) await check(c);
    await click(root, '确认复制 1 条');
    if (changed) expect(api.post).toHaveBeenCalledTimes(1);
    else expect(api.post).toHaveBeenNthCalledWith(2, '/admin/basic/currency/month', [version(b)], { params: { preview: false } });
  });
  it('面辅料合并只看已授权且明确停用的状态，旧值缺失和数量上限分别处理', () => {
    const hidden = { ...version(a), get disabledFlag(): boolean { throw new Error('不应读取未授权状态'); } };
    expect(materialMergeIssue([hidden, b], false)).toBe('');
    expect(materialMergeIssue([{ ...a, disabledFlag: true }, b], false)).toBe('');
    expect(materialMergeIssue([version(a), { ...version(b), disabledFlag: null }], true)).toBe('');
    const rows = Array.from({ length: 500 }, (_, i) => ({ id: String(i + 1), version: 1 }));
    expect(materialMergeIssue(rows, true)).toBe('');
    expect(materialMergeIssue([...rows, c], true)).toContain('500');
    expect(materialMergeIssue([a], true)).toContain('500');
  });
  it.each([0, 1, 2])('任一停用项均阻止合并，删除独立判定，绕过按钮也不开窗（第 %i 项）', async (i) => {
    const { root, check, disabled, table } = await mount(Material);
    const rows = table()['data-source'] ?? table().dataSource;
    rows[i].disabledFlag = true;
    await check(rows[i]);
    expect(disabled('删除')).toBe(false);
    await check(a, b, c);
    expect(disabled('合并物料')).toBe(true);
    expect(content(root)).toContain('已选档案中有停用项');
    const button = all(root).find((n) => n.props.onClick && content(n).trim() === '合并物料')!;
    await button.props.onClick();
    await settle();
    expect(content(root)).not.toContain('确认合并');
    expect(api.put).not.toHaveBeenCalled();
    await check(...[a, b, c].filter((_, index) => i !== index));
    expect(disabled('合并物料')).toBe(false);
    expect(content(root)).not.toContain('已选档案中有停用项');
  });
  it('既有操作授权通过但状态不可见时不额外禁用入口，也不显示停用提示', async () => {
    api.denied.add('materialItem.disabledFlag');
    const { root, check, table } = await mount(Material);
    (table()['data-source'] ?? table().dataSource)[1].disabledFlag = true;
    await check(a, b);
    const button = all(root).find((n) => n.props.onClick && content(n).trim() === '合并物料')!;
    expect(button.props.disabled).toBe(false);
    expect(button.props.title).not.toContain('停用');
    expect(content(root)).not.toContain('已选档案中有停用项');
  });
  it.each(['来源停用', '保留项停用', '版本变化', '改选', '撤去合并权限', '正常'])('面料合并确认时复核整批状态和版本（%s）', async (change) => {
    const { root, check, table, disabled } = await mount(Material);
    const rows = table()['data-source'] ?? table().dataSource;
    await check(a, b, c);
    await click(root, '合并物料');
    expect(disabled('确认合并')).toBe(true);
    all(root).find((n) => n.type === 'radio-group')!.props['onUpdate:value'](b.id);
    await settle();
    expect(disabled('确认合并')).toBe(false);
    const confirm = all(root).find((n) => n.props.onClick && content(n).trim() === '确认合并')!;
    if (change === '来源停用' || change === '保留项停用') {
      rows[change === '来源停用' ? 2 : 1].disabledFlag = true;
      await check(a, b, c);
      expect(disabled('确认合并')).toBe(true);
      expect(all(root).some((n) => n.props.message?.includes('已选档案中有停用项'))).toBe(true);
    } else if (change === '改选') await check(a, b);
    else if (change === '版本变化') rows[2].version++;
    else if (change === '撤去合并权限') api.denied.add('material:item:merge');
    // 保留旧事件引用，直接调用以核对提交函数，不依赖按钮禁用或 DOM 更新。
    await confirm.props.onClick();
    await settle();
    if (change === '正常') expect(api.put).toHaveBeenCalledExactlyOnceWith('/admin/material/item/merger', {
      ...version(a), targetId: b.id, targetVersion: b.version, additionalSources: [version(c)],
    });
    else expect(api.put).not.toHaveBeenCalled();
  });
  it.each([true, false])('同步款号锁定所勾面料，并只更新选中款号（确认前改选 %s）', async (changed) => {
    const { root, check, focus } = await mount(Material);
    await focus(a);
    await check(b);
    await click(root, '同步款号');
    expect(api.get).toHaveBeenCalledWith('/admin/material/item/' + b.id + '/references');
    const dialog = all(root).find((n) => n.type === 'modal' && n.props.open)!;
    expect(content(dialog)).toContain(b.name + ' · 来源版本 ' + b.version);
    all(dialog)
      .find((n) => n.type === 'checkbox-group')!
      .props['onUpdate:value']([c.id]);
    await settle();
    if (changed) await check(a);
    await click(dialog, '同步所选（1）');
    if (changed) expect(api.put).not.toHaveBeenCalled();
    else
      expect(api.put).toHaveBeenCalledExactlyOnceWith('/admin/material/item/references', {
        materialId: b.id,
        sourceVersion: b.version,
        rows: [version(c)],
      });
  });
});
