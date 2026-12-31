import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, type App } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import ItemList from '../list.vue';

const api = vi.hoisted(() => ({
  page: vi.fn(),
  move: vi.fn(),
  batchApprove: vi.fn(),
  batchRevoke: vi.fn(),
  allowOrder: vi.fn(),
  cancelOrder: vi.fn(),
  exportExcel: vi.fn(),
  design: vi.fn(),
  formalize: vi.fn(),
  syncPeers: vi.fn(),
  generateColors: vi.fn(),
  volumes: vi.fn(),
  detail: vi.fn(),
  user: vi.fn(),
  current: vi.fn(),
  reset: vi.fn(),
  restore: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  leave: vi.fn(),
  close: vi.fn(),
  opened: vi.fn(),
}));
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: api }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: api.user }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: api.current,
  isStaleSessionError: () => false,
  readSaveFailure: (error: unknown) => error,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { success: api.success, warning: api.warning },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('@ant-design/icons-vue', () => ({
  UpOutlined: 'up',
  DownOutlined: 'down',
  ReloadOutlined: 'reload',
  PlusOutlined: 'add',
  SearchOutlined: 'search',
}));
vi.mock('/@/components/business/product/usage-link', () => ({ useUsageLink: vi.fn() }));
vi.mock('/@/components/business/product/category-tree-select/sidebar', () => ({ useCategorySidebar: () => false }));
vi.mock('/@/components/business/partner/reference', () => ({ canReference: () => false }));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ searchable: ref([]), columns: ref([]), schema: ref({}), filters: ref({}) }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: container('company') }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: 'pins' }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: 'settings' }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/archive-import.vue', () => ({ default: 'archive-import' }));
vi.mock('/@/components/business/product/dispatch-preview.vue', () => ({ default: 'dispatch-preview' }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: 'product-photo' }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: 'category' }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: 'partner' }));
vi.mock('/@/components/business/sample/quote-batch.vue', () => ({ default: 'quote' }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'bool' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'select' }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: 'upload' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'operator' }));
vi.mock('../form.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      setup(_, { attrs, expose }) {
        expose({ beforeLeave: api.leave, close: api.close, get open() { return api.opened(); } });
        return () => h('form-stub', attrs);
      },
    }),
  };
});
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('grid') }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      props: ['open'],
      emits: ['close'],
      inheritAttrs: false,
      setup(props, { attrs, slots, expose, emit }) {
        expose({ captureScroll: () => api.restore, resetChanges: api.reset });
        return () =>
          props.open ? h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: () => emit('close') }) ?? [])]) : null;
      },
    }),
  };
});

const first = '9223372036854775806';
const second = '9223372036854775807';
const row = (id: string, version: number, volume?: string) => ({ id, code: id === first ? 'A' : 'B', version, volume });
type ListRow = ReturnType<typeof row> & { categoryId?: string; designDescription?: string; theme?: string; orderAllowedFlag?: boolean; orderAllowedTime?: string };
const page = (...list: ListRow[]) => ({ data: { list, total: list.length } });
const initial = page(row(first, 3), row(second, 7, '2.1000'));
const staff = reactive({
  id: '101',
  permissionsReady: true,
  sessionGeneration: 1,
  permissionVersion: 'a',
  writable: true,
  hidden: new Set<string>(),
  denied: new Set<string>(),
  hasPermission(action: string) {
    return !this.denied.has(action) && [
      'product:item:query',
      'product:item:add',
      'product:item:batchApprove',
      'product:item:batchRevoke',
      'product:item:allowOrder',
      'product:item:cancelOrder',
      'product:item:export',
      'product:item:design',
      'product:item:formalize',
      'product:item:update',
      'product:item:move',
      'product:category:query',
      'product:item:syncPeers',
      'product:item:generateColors',
      'product:color:query',
    ].includes(action);
  },
  canViewField(_: string, field: string) {
    return !this.hidden.has(field) && ['code', 'volume', 'approvedFlag', 'designFlag', 'disabledFlag', 'quoteSubmittedFlag',
      'orderAllowedFlag', 'orderAllowedTime', 'categoryId', 'name', 'designDescription', 'theme', 'colors'].includes(field);
  },
  canEditField(_: string, field: string) {
    return ['categoryId', 'volume', 'designDescription', 'theme', 'colors'].includes(field) && this.writable;
  },
});
let app: App<TestNode>;
beforeEach(() => {
  staff.writable = true;
  staff.id = '101';
  staff.hidden.clear();
  staff.denied.clear();
  api.leave.mockResolvedValue(true);
  api.opened.mockReturnValue(false);
  api.user.mockReturnValue(staff);
  api.current.mockReturnValue(true);
  api.move.mockResolvedValue({});
  api.syncPeers.mockResolvedValue({});
  api.generateColors.mockResolvedValue({});
  api.volumes.mockResolvedValue({});
  api.page.mockResolvedValue(initial);
});
afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

async function mount() {
  const root = node('root');
  app = renderer.createApp(ItemList);
  app.component(
    'a-dropdown',
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('dropdown', [...(slots.default?.() ?? []), ...(slots.overlay?.() ?? [])]),
    })
  );
  for (const tag of [
    'spin',
    'tooltip',
    'input',
    'form',
    'form-item',
    'radio-group',
    'radio-button',
    'button',
    'space',
    'row',
    'modal',
    'pagination',
    'alert',
    'card',
    'tag',
    'select',
    'menu',
    'menu-item',
    'checkbox',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  app.mount(root);
  await settle();
  const find = (type: string, scope = root) => all(scope).filter((el) => el.type === type);
  const grid = () => find('grid')[0].props;
  const panel = () => find('panel')[0];
  const inputs = () => find('input', panel()).map((input) => input.props);
  const fill = async (index: number, value: string) => {
    inputs()[index]['onUpdate:value'](value);
    await settle();
  };
  const open = async (...keys: string[]) => {
    grid().rowSelection.onChange(keys);
    await settle();
    await click(root, '批量填写体积');
  };
  const save = () => click(panel(), '保存变更');
  const action = () => find('button', panel()).find((el) => content(el).trim() === '保存变更')!.props;
  return { root, find, grid, panel, inputs, fill, open, save, action };
}

describe('按正式款、设计款和全部进入档案', () => {
  const switcher = (screen: Awaited<ReturnType<typeof mount>>) => screen.find('radio-group')[0]?.props;
  const choose = async (screen: Awaited<ReturnType<typeof mount>>, key: string) => {
    await switcher(screen)['onUpdate:value'](key);
    await settle();
  };
  const initialFlag = (screen: Awaited<ReturnType<typeof mount>>) => screen.find('form-stub')[0].props['initial-design-flag'];
  it('正式款默认、设计款与全部独立查询，切换清勾选，重置保留入口，导出沿用已执行条件', async () => {
    const screen = await mount();
    expect(screen.find('radio-button').map(content)).toEqual(['正式款', '设计款', '全部']);
    expect(switcher(screen).value).toBe('formal');
    expect(api.page).toHaveBeenCalledWith(expect.objectContaining({ designFlag: false }));
    expect(initialFlag(screen)).toBe(false);
    Object.assign(screen.grid().query, { pageNum: 4, keyword: '大衣', orderAllowedFlag: false });
    screen.grid().rowSelection.onChange([first]);
    await choose(screen, 'design');
    expect(screen.grid().rowSelection.selectedRowKeys).toEqual([]);
    expect(initialFlag(screen)).toBe(true);
    const request = expect.objectContaining({ designFlag: true, keyword: '大衣', pageNum: 1, orderAllowedFlag: false });
    expect(api.page).toHaveBeenLastCalledWith(request);
    await click(screen.root, '导出');
    expect(api.exportExcel).toHaveBeenCalledWith(request);
    await click(screen.root, '重置');
    expect(api.page.mock.calls.at(-1)?.[0]).toMatchObject({ pageNum: 1, designFlag: true });
    expect(api.page.mock.calls.at(-1)?.[0]).not.toHaveProperty('keyword');
    await choose(screen, 'all');
    expect(api.page.mock.calls.at(-1)?.[0]).not.toHaveProperty('designFlag');
    expect(initialFlag(screen)).toBe(false);
    expect(content(screen.root)).toContain('新建正式款');
  });
  it('记住用户本次选择，切换账号不串用，损坏或禁用本地存储仍可查询', async () => {
    const memory = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => memory.get(key) ?? 'unknown',
      setItem: (key: string, value: string) => memory.set(key, value),
    });
    const screen = await mount();
    expect(switcher(screen).value).toBe('formal');
    await choose(screen, 'design');
    expect([...memory.values()]).toEqual(['design']);
    staff.id = '102';
    await settle();
    expect(switcher(screen).value).toBe('formal');
    staff.id = '101';
    await settle();
    expect(switcher(screen).value).toBe('design');
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } });
    staff.id = '103';
    await settle();
    expect(switcher(screen).value).toBe('formal');
    await choose(screen, 'design');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ designFlag: true }));
  });
  it('只有新增权时保留新建入口，隐藏查询、款类标记和流转入口', async () => {
    staff.denied.add('product:item:query');
    const screen = await mount();
    expect(switcher(screen)).toBeUndefined();
    expect(initialFlag(screen)).toBeUndefined();
    expect(content(screen.root)).toContain('新建');
    expect(content(screen.root)).not.toContain('转正式款');
    expect(content(screen.root)).not.toContain('转设计款');
    expect(api.page).not.toHaveBeenCalled();
  });
  it('隐藏字段时隐藏阶段、撤销筛选且不会按当前款类默认建档', async () => {
    const screen = await mount();
    await choose(screen, 'design');
    screen.grid().rowSelection.onChange([first]);
    staff.hidden.add('designFlag');
    await settle();
    expect(switcher(screen)).toBeUndefined();
    expect(screen.grid().rowSelection.selectedRowKeys).toEqual([]);
    expect(initialFlag(screen)).toBeUndefined();
    expect(content(screen.root)).not.toContain('设计款');
    expect(screen.grid().columns.some((col: { dataIndex: string }) => col.dataIndex === 'designFlag')).toBe(false);
    expect(api.page.mock.calls.at(-1)?.[0]).not.toHaveProperty('designFlag');
    await click(screen.root, '导出');
    expect(api.exportExcel.mock.calls.at(-1)?.[0]).not.toHaveProperty('designFlag');
  });
  it('草稿未确认时留在原入口，转款回读带动入口，普通刷新不重复切换', async () => {
    const screen = await mount();
    api.opened.mockReturnValue(true);
    api.leave.mockResolvedValueOnce(false);
    await choose(screen, 'design');
    expect(api.close).not.toHaveBeenCalled();
    expect(api.page).toHaveBeenCalledOnce();
    expect(switcher(screen).value).toBe('formal');
    const reload = screen.find('form-stub')[0].props.onReloadList;
    await reload(first, true);
    await settle();
    expect(switcher(screen).value).toBe('design');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 1, designFlag: true }));
    await reload(first);
    expect(switcher(screen).value).toBe('design');
    await reload(first, false);
    await settle();
    expect(switcher(screen).value).toBe('formal');
  });
});

describe('款号列表保存回填', () => {
  it('回填后只保留仍可见记录的勾选，并按保存主键更新导航', async () => {
    const { grid, find } = await mount();
    grid().rowSelection.onChange([first, second]);
    await settle();
    api.page.mockResolvedValueOnce(page(row(second, 9, '3.5000')));
    await find('form-stub')[0].props.onReloadList(second);
    await settle();
    expect(grid().rowSelection.selectedRowKeys).toEqual([second]);
    expect(find('form-stub')[0].props.navigation.recordKey).toBe(second);
  });
});

describe('批量移动款号分类', () => {
  const entry = (id: string, version: number, categoryId: string) => ({ ...row(id, version), categoryId });
  async function selectMove() {
    api.page.mockResolvedValueOnce(page(entry(first, 3, '10'), entry(second, 7, '20')));
    const { root, find, grid, panel } = await mount();
    grid().rowSelection.onChange([first, second]);
    await settle();
    await click(root, '批量移动分类');
    const choose = async (id: string) => {
      find('category', panel())[0].props['onUpdate:value'](id);
      await settle();
    };
    const action = () => find('button', panel()).find((el) => content(el).trim() === '确认移动')!.props;
    const save = () => click(panel(), '确认移动');
    await choose('20');
    return { panel, find, grid, choose, save, action };
  }
  it('跳过已在目标分类的款号，按返回版本连续移动，用户手动关闭时保留可见勾选', async () => {
    const { panel, grid, choose, save, action } = await selectMove();
    const original = panel();
    api.page.mockResolvedValueOnce(page(entry(second, 7, '20'), entry(first, 6, '20')));
    await save();
    expect(api.move).toHaveBeenCalledWith('20', [{ id: first, version: 3 }]);
    expect(panel()).toBe(original);
    expect(panel().props.draft.categoryId).toBe('20');
    expect(panel().props.dirty).toBe(false);
    expect(action().disabled).toBe(true);
    expect(api.restore).toHaveBeenCalledOnce();
    await choose('30');
    api.page.mockResolvedValueOnce(page(entry(second, 12, '30')));
    api.detail.mockResolvedValueOnce({ data: entry(first, 15, '30') });
    await save();
    expect(api.move).toHaveBeenLastCalledWith('30', [
      { id: first, version: 6 },
      { id: second, version: 7 },
    ]);
    expect(api.detail).toHaveBeenCalledWith(first);
    expect(panel()).toBe(original);
    await click(panel(), '关闭');
    expect(panel()).toBeUndefined();
    expect(grid().rowSelection.selectedRowKeys).toEqual([second]);
  });
  it('业务校验失败保留选择，保存后回读分类不一致时保留窗口并禁止重提', async () => {
    const { panel, find, save, action } = await selectMove();
    api.move.mockRejectedValueOnce({ code: 30001 });
    await save();
    expect(panel().props.dirty).toBe(true);
    expect(action().disabled).toBe(false);
    api.page.mockResolvedValueOnce(page(entry(first, 6, '21'), entry(second, 8, '20')));
    await save();
    expect(find('alert', panel())[0].props.message).toContain('分类已保存');
    expect(action().disabled).toBe(true);
    await action().onClick();
    expect(api.move).toHaveBeenCalledTimes(2);
  });
  it('请求期间不允许重复点击，撤权后晚到结果不再回填', async () => {
    const { panel, action } = await selectMove();
    let resolve!: (value: unknown) => void;
    api.move.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    const post = action().onClick;
    const pending = post();
    await post();
    expect(api.move).toHaveBeenCalledOnce();
    staff.writable = false;
    await settle();
    expect(panel()).toBeUndefined();
    resolve({});
    await pending;
    expect(api.page).toHaveBeenCalledOnce();
    expect(api.success).not.toHaveBeenCalled();
  });
});

describe('款号列表主档审核与阶段切换', () => {
  const item = (id: string, version: number, approvedFlag = false, designFlag = false) =>
    ({ ...row(id, version), approvedFlag, designFlag, disabledFlag: false, quoteSubmittedFlag: false });
  async function browse(...list: ListRow[]) {
    api.page.mockResolvedValueOnce(page(...list));
    const screen = await mount();
    const select = async (...keys: string[]) => {
      screen.grid().rowSelection.onChange(keys);
      await settle();
    };
    const button = (label: string) => screen.find('button').find((entry) => content(entry).trim() === label);
    const reason = (label: string) => button(label)?.parent?.props['aria-label'];
    return { ...screen, select, button, reason };
  }
  it('批量转款按目标阶段回读并保留可见勾选，未选中的款号不进入提交', async () => {
    const screen = await browse(item(first, 3), item(second, 7));
    await screen.select(first);
    await click(screen.root, '转设计款');
    api.page.mockResolvedValueOnce(page(item(first, 4, false, true)));
    await click(screen.root, '确认转设计款');
    expect(api.design).toHaveBeenCalledWith({ rows: [{ id: first, version: 3 }] });
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ designFlag: true }));
    expect(screen.find('radio-group')[0].props.value).toBe('design');
    expect(screen.grid().rowSelection.selectedRowKeys).toEqual([first]);
    await click(screen.root, '转正式款');
    api.page.mockResolvedValueOnce(page(item(first, 5)));
    await click(screen.root, '确认转正式款');
    expect(api.formalize).toHaveBeenCalledWith({ rows: [{ id: first, version: 4 }] });
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ designFlag: false }));
    expect(screen.find('radio-group')[0].props.value).toBe('formal');
  });
  it('无审核查看权也能跨阶段批量允许下单和取消，保留勾选，并按新版本继续', async () => {
    staff.hidden.add('approvedFlag');
    const firstRow = { ...item(first, 3), orderAllowedFlag: false };
    const secondRow = { ...item(second, 7, true, true), orderAllowedFlag: false };
    const { root, button, select, grid } = await browse(firstRow, secondRow);
    expect(button('款号审核')).toBeUndefined();
    await select(first, second);
    await click(root, '允许下单');
    expect(content(root)).toContain('本次操作 2 款');
    const allowed = { orderAllowedFlag: true, orderAllowedTime: '2026-12-31 09:15:00' };
    api.page.mockResolvedValueOnce(page({ ...firstRow, ...allowed, version: 4 }, { ...secondRow, ...allowed, version: 8 }));
    await click(root, '确认允许下单');
    expect(api.allowOrder).toHaveBeenCalledWith({ rows: [{ id: first, version: 3 }, { id: second, version: 7 }] });
    expect(grid().rowSelection.selectedRowKeys).toEqual([first, second]);
    expect(button('允许下单')?.props.disabled).toBe(true);
    await click(root, '取消下单');
    api.page.mockResolvedValueOnce(page({ ...firstRow, version: 5 }, { ...secondRow, version: 9 }));
    await click(root, '确认取消下单');
    expect(api.cancelOrder).toHaveBeenCalledWith({ rows: [{ id: first, version: 4 }, { id: second, version: 8 }] });
    expect(button('允许下单')?.props.disabled).toBe(false);
  });
  it('混选、缺失标记、停用、送审和内建款都不能提交下单许可', async () => {
    const allowed = { ...item(first, 3), orderAllowedFlag: true };
    const denied = { ...item(second, 7), orderAllowedFlag: false };
    const disabled = { ...denied, id: '3', disabledFlag: true };
    const quoted = { ...denied, id: '4', quoteSubmittedFlag: true };
    const internal = { ...denied, id: '5', ownerSetId: first };
    const { select, button, reason } = await browse(allowed, denied, disabled, quoted, internal, row('6', 1));
    await select(first, second);
    expect(reason('允许下单')).toContain('不能重复');
    expect(reason('取消下单')).toContain('只能取消');
    for (const [id, text] of [['3', '停用'], ['4', '送审'], ['5', '内建款'], ['6', '未取得允许下单状态']]) {
      await select(id);
      expect(reason('允许下单')).toContain(text);
      expect(button('取消下单')?.props.disabled).toBe(true);
    }
  });
  it('布尔否、时间筛排和导出共用查询条件，个人列偏好不得恢复撤权列', async () => {
    const { root, find, grid, button } = await browse(item(first, 3));
    const columns = () => grid().columns.map((column: { dataIndex: string }) => column.dataIndex);
    const filter = () => find('form-item').find((entry) => entry.props.label === '允许下单');
    expect(columns()).toEqual(expect.arrayContaining(['orderAllowedFlag', 'orderAllowedTime']));
    find('bool', filter()!)[0].props['onUpdate:value'](false);
    const header = { headerFilters: [{ field: 'orderAllowedTime', value: '2026-12' }], headerSort: { field: 'orderAllowedFlag', asc: true } };
    Object.assign(grid().query, header, { pageNum: 3 });
    grid().onQueryChange();
    await settle();
    const expected = expect.objectContaining({ ...header, orderAllowedFlag: false, pageNum: 1 });
    expect(api.page).toHaveBeenLastCalledWith(expected);
    await click(root, '导出');
    expect(api.exportExcel).toHaveBeenCalledWith(expected);
    const preferences = find('operator')[0].props;
    const saved = preferences.modelValue;
    preferences['onUpdate:modelValue'](saved.filter((column: { dataIndex: string }) => column.dataIndex !== 'orderAllowedTime'));
    await settle();
    expect(columns()).not.toContain('orderAllowedTime');
    expect(columns()).toContain('orderAllowedFlag');
    staff.hidden.add('orderAllowedTime');
    await settle();
    find('operator')[0].props['onUpdate:modelValue'](saved);
    await settle();
    expect(columns()).not.toContain('orderAllowedTime');
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ headerFilters: [], orderAllowedFlag: false }));
    staff.hidden.delete('orderAllowedTime');
    staff.hidden.add('orderAllowedFlag');
    await settle();
    expect(filter()).toBeUndefined();
    expect(button('允许下单')).toBeUndefined();
    expect(button('取消下单')).toBeUndefined();
    expect(columns()).not.toContain('orderAllowedTime');
    expect(columns()).not.toContain('orderAllowedFlag');
    expect(api.page.mock.calls.at(-1)?.[0]).not.toHaveProperty('orderAllowedFlag');
    expect(api.page.mock.calls.at(-1)?.[0]).not.toHaveProperty('headerSort');
  });
  it('允许下单的款号锁定批量体积和生成款色，仍可作为只读同步来源', async () => {
    const source = { ...item(first, 3), orderAllowedFlag: true, designDescription: '翻领' };
    const target = { ...item(second, 7), orderAllowedFlag: false, designDescription: '圆领' };
    const { root, select, panel, find, inputs } = await browse(source, target);
    await select(first, second);
    await click(root, '批量填写体积');
    expect(inputs()[0].disabled).toBe(true);
    expect(inputs()[1].disabled).toBe(false);
    expect(find('form-item', panel())[0].props.help).toContain('取消下单');
    await click(panel(), '关闭');
    await click(root, '生成款色');
    find('select', panel())[0].props['onUpdate:value'](['911']);
    await settle();
    expect(find('button', panel())[1].props.disabled).toBe(true);
    await click(panel(), '关闭');
    await click(root, '同步同类款');
    find('select', panel())[0].props['onUpdate:value'](second);
    await settle();
    expect(find('button', panel())[1].props.disabled).toBe(true);
    find('select', panel())[0].props['onUpdate:value'](first);
    await settle();
    expect(find('button', panel())[1].props.disabled).toBe(false);
  });
  it('当前行可单独操作，批量勾选优先，审核后核对版本及离开筛选的记录并保留可见勾选', async () => {
    const a = item(first, 3), b = item(second, 7, false, true);
    const { root, select, button, grid, reason } = await browse(a, b);
    expect(reason('款号审核')).toContain('先选择');
    grid().customRow(a).onClick({ detail: 1, target: {} });
    await settle();
    expect(button('款号审核')?.props.disabled).toBe(false);
    expect(button('转设计款')?.props.disabled).toBe(false);
    await select(second);
    expect(button('转正式款')?.props.disabled).toBe(false);
    await select(first, second);
    expect(reason('转设计款')).toContain('仅正式款');
    expect(reason('转正式款')).toContain('仅设计款');
    await click(root, '款号审核');
    expect(content(root)).toContain('本次操作 2 款');
    api.page.mockResolvedValueOnce(page(item(first, 4, true)));
    api.detail.mockResolvedValueOnce({ data: item(second, 8, true, true) });
    await click(root, '确认款号审核');
    expect(api.batchApprove).toHaveBeenCalledWith({ rows: [{ id: first, version: 3 }, { id: second, version: 7 }] });
    expect(api.detail).toHaveBeenCalledWith(second);
    expect(api.success).toHaveBeenCalledWith('款号审核成功');
    expect(grid().rowSelection.selectedRowKeys).toEqual([first]);
    expect(button('确认款号审核')).toBeUndefined();
    await click(root, '款号反审核');
    api.page.mockResolvedValueOnce(page(item(first, 5)));
    await click(root, '确认款号反审核');
    expect(api.batchRevoke).toHaveBeenCalledWith({ rows: [{ id: first, version: 4 }] });
  });
  it('混选审核状态、停用、送审、内建款、缺状态均给出原因且不能提交', async () => {
    const disabled = { ...item('3', 1), disabledFlag: true };
    const quoted = { ...item('4', 1), quoteSubmittedFlag: true };
    const internal = { ...item('5', 1), ownerSetId: first };
    const { select, reason, button } = await browse(item(first, 3), item(second, 7, true), disabled, quoted, internal, row('6', 1));
    await select(first, second);
    expect(reason('款号审核')).toContain('未审核');
    expect(reason('款号反审核')).toContain('已审核');
    expect(reason('转设计款')).toContain('先反审核');
    for (const [id, text] of [['3', '停用'], ['4', '送审'], ['5', '内建款'], ['6', '未取得款号审核状态']]) {
      await select(first, id);
      expect(reason('款号审核')).toContain(text);
      expect(button('款号审核')?.props.disabled).toBe(true);
      button('款号审核')?.props.onClick();
      await settle();
      expect(button('确认款号审核')).toBeUndefined();
    }
  });
  it('确认期间换选不能将原操作发给新目标，业务失败仍保留确认和勾选', async () => {
    const { root, select, button, grid } = await browse(item(first, 3), item(second, 7));
    await select(first);
    await click(root, '转设计款');
    const confirm = button('确认转设计款')!.props;
    await select(second);
    expect(confirm.disabled).toBe(true);
    await confirm.onClick();
    expect(api.design).not.toHaveBeenCalled();
    await select(first);
    api.design.mockRejectedValueOnce({ code: 30001 });
    await click(root, '确认转设计款');
    expect(button('确认转设计款')?.props.disabled).toBe(false);
    expect(api.page).toHaveBeenCalledOnce();
    expect(grid().rowSelection.selectedRowKeys).toEqual([first]);
    expect(api.success).not.toHaveBeenCalled();
  });
  it.each(['网络异常', '版本未推进', '阶段不符'])('写入防连点，%s时关闭确认框仍须重新查询', async (issue) => {
    const { root, select, button, reason, find } = await browse(item(first, 3, false, true));
    await select(first);
    await click(root, '转正式款');
    let finish!: () => void;
    api.formalize.mockReturnValueOnce(new Promise<void>((resolve, reject) => {
      finish = issue === '网络异常' ? () => reject(new Error('network')) : resolve;
    }));
    const confirm = button('确认转正式款')!.props;
    const pending = confirm.onClick();
    await confirm.onClick();
    expect(api.formalize).toHaveBeenCalledOnce();
    if (issue !== '网络异常') api.page.mockResolvedValueOnce(page(item(first, issue === '版本未推进' ? 3 : 4, false, issue === '阶段不符')));
    finish();
    await pending;
    await settle();
    expect(confirm.disabled).toBe(true);
    expect(find('alert').some((el) => el.props.message?.includes('勿重复提交'))).toBe(true);
    expect(api.success).not.toHaveBeenCalled();
    await click(root, '关闭');
    expect(reason('转正式款')).toContain('重新查询');
    api.page.mockResolvedValueOnce(page(item(first, 5, false, true)));
    await find('operator')[0].props.refresh();
    await settle();
    await select(first);
    expect(button('转正式款')?.props.disabled).toBe(false);
  });
  it('批量提交后权限变化不回填或显示成功提示', async () => {
    const { root, select, button } = await browse(item(first, 3));
    await select(first);
    await click(root, '款号审核');
    let finish!: () => void;
    api.batchApprove.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const pending = button('确认款号审核')!.props.onClick();
    staff.permissionVersion += 'x';
    await settle();
    expect(button('确认款号审核')).toBeUndefined();
    finish();
    await pending;
    expect(api.page).toHaveBeenCalledOnce();
    expect(api.success).not.toHaveBeenCalled();
  });
});

describe('款号流转中的批量资料修改', () => {
  const source = { ...row(first, 3), designDescription: '翻领', theme: '秋冬' };
  async function openFlow(label: string) {
    api.page.mockResolvedValueOnce(page(source, row(second, 7)));
    const view = await mount();
    view.grid().rowSelection.onChange([first, second]);
    await settle();
    await click(view.root, label);
    const panel = view.panel();
    const select = async (id: string | string[]) => {
      view.find('select', panel)[0].props['onUpdate:value'](id);
      await settle();
    };
    const button = () => view.find('button', panel)[1].props;
    return { ...view, panel, select, button };
  }
  it('同步同类款保留来源、勾选及新版本，只再同步后续不一致字段', async () => {
    const { panel, select, button, find, grid } = await openFlow('同步同类款');
    await select(first);
    api.page.mockResolvedValueOnce(page({ ...row(second, 9), designDescription: '翻领' }, source));
    await click(panel, '同步所选资料');
    expect(api.syncPeers).toHaveBeenCalledWith({
      source: { id: first, version: 3 },
      rows: [{ id: second, version: 7 }],
      peerFields: ['designDescription'],
    });
    expect(find('panel')[0]).toBe(panel);
    expect(find('select', panel)[0].props.value).toBe(first);
    expect(find('checkbox', panel)[0].props.checked).toBe(true);
    expect(button().disabled).toBe(true);
    find('checkbox', panel)[1].props.onChange();
    await settle();
    api.page.mockResolvedValueOnce(page(source, { ...source, id: second, version: 12 }));
    await click(panel, '同步所选资料');
    expect(api.syncPeers).toHaveBeenLastCalledWith({ source: { id: first, version: 3 }, rows: [{ id: second, version: 9 }], peerFields: ['theme'] });
    expect(grid().rowSelection.selectedRowKeys).toEqual([first, second]);
    expect(panel.props.dirty).toBe(false);
  });
  it('生成款色保留已选项，允许已有颜色款号版本不变，下一批只处理新色', async () => {
    const { panel, select, button, find } = await openFlow('生成款色');
    await select(['911']);
    api.page.mockResolvedValueOnce(page(row(second, 8), source));
    await click(panel, '生成所选款色');
    expect(api.generateColors).toHaveBeenCalledWith({
      rows: [
        { id: first, version: 3 },
        { id: second, version: 7 },
      ],
      colorIds: ['911'],
    });
    expect(find('panel')[0]).toBe(panel);
    expect(find('select', panel)[0].props.value).toEqual(['911']);
    expect(button().disabled).toBe(true);
    await select(['911', '912']);
    api.page.mockResolvedValueOnce(page(row(first, 5), row(second, 11)));
    await click(panel, '生成所选款色');
    expect(api.generateColors).toHaveBeenLastCalledWith({
      rows: [
        { id: first, version: 3 },
        { id: second, version: 8 },
      ],
      colorIds: ['912'],
    });
    expect(panel.props.dirty).toBe(false);
  });
  it('生成款色业务校验失败保留选择，回读失败时禁止再提交', async () => {
    const { panel, select, button, find } = await openFlow('生成款色');
    await select(['911']);
    api.generateColors.mockRejectedValueOnce({ code: 30001 });
    await click(panel, '生成所选款色');
    expect(find('select', panel)[0].props.value).toEqual(['911']);
    expect(button().disabled).toBe(false);
    api.page.mockRejectedValueOnce(new Error('超时'));
    await click(panel, '生成所选款色');
    expect(find('alert', panel)[0].props.message).toContain('已保存');
    expect(button().disabled).toBe(true);
    await button().onClick();
    expect(api.generateColors).toHaveBeenCalledTimes(2);
  });
});

describe('批量填写款号体积', () => {
  it('按 ID 回填原顺序，保留窗口，二次仅更新修改的行并使用回读版本', async () => {
    const { open, panel, inputs, fill, save, grid, action } = await mount();
    await open(first, second);
    const original = panel();
    await fill(1, '2.10');
    expect(action().disabled).toBe(true);
    await fill(0, '0');
    api.page.mockResolvedValueOnce(page(row(second, 9, '3.5000'), row(first, 8, '0.0000')));
    await save();
    expect(api.volumes).toHaveBeenCalledWith([{ id: first, version: 3, volume: '0' }]);
    expect(api.detail).not.toHaveBeenCalled();
    expect(panel()).toBe(original);
    expect(inputs().map((field) => field.value)).toEqual(['0', '3.5']);
    expect(action().disabled).toBe(true);
    expect(panel().props.dirty).toBe(false);
    expect(api.reset).toHaveBeenCalledOnce();
    expect(api.restore).toHaveBeenCalledOnce();
    await fill(1, '12345678901234.1234');
    api.page.mockResolvedValueOnce(page(row(first, 8, '0'), row(second, 11, '12345678901234.1234')));
    await save();
    expect(api.volumes).toHaveBeenLastCalledWith([{ id: second, version: 9, volume: '12345678901234.1234' }]);
    expect(panel()).toBe(original);
    await click(panel(), '关闭');
    expect(panel()).toBeUndefined();
    expect(grid().rowSelection.selectedRowKeys).toEqual([first, second]);
  });

  it('按原条件刷新列表，已不符合未填写筛选的款号从详情补读，保留当前批次', async () => {
    const { root, find, open, panel, inputs, fill, save, grid } = await mount();
    await click(root, '展开');
    const toggle = find('bool').find((el) => el.props['true-label'] === '已填写')!;
    toggle.props['onUpdate:value'](false);
    api.page.mockResolvedValueOnce(page(row(first, 3), row(second, 7)));
    find('form')[0].props.onFinish();
    await settle();
    await open(first, second);
    await fill(0, '4.3');
    api.page.mockResolvedValueOnce(page(row(second, 7)));
    api.detail.mockResolvedValueOnce({ data: row(first, 11, '4.3000') });
    await save();
    expect(api.page).toHaveBeenLastCalledWith(expect.objectContaining({ hasVolume: false }));
    expect(api.detail).toHaveBeenCalledOnce();
    expect(api.detail).toHaveBeenCalledWith(first);
    expect(inputs().map((field) => field.value)).toEqual(['4.3', '']);
    await fill(0, '4.4');
    api.page.mockResolvedValueOnce(page(row(second, 7)));
    api.detail.mockResolvedValueOnce({ data: row(first, 12, '4.4000') });
    await save();
    expect(api.volumes).toHaveBeenLastCalledWith([{ id: first, version: 11, volume: '4.4' }]);
    await click(panel(), '关闭');
    expect(grid().rowSelection.selectedRowKeys).toEqual([second]);
  });

  it('已保存但一行失去访问权时只锁定该行，不重试失败行', async () => {
    const { open, panel, find, inputs, fill, save } = await mount();
    await open(first, second);
    await fill(0, '7');
    api.page.mockResolvedValueOnce(page(row(second, 7, '2.1')));
    api.detail.mockRejectedValueOnce({ code: 30005 });
    await save();
    expect(inputs()[0]).toMatchObject({ value: '', disabled: true });
    expect(find('form-item', panel())[0].props).toMatchObject({ label: '第 1 行', help: '已无查看权限' });
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('体积已保存'));
    expect(inputs()[1].disabled).toBe(false);
    await fill(1, '2.2');
    api.page.mockResolvedValueOnce(page(row(second, 8, '2.2000')));
    await save();
    expect(api.detail).toHaveBeenCalledOnce();
    expect(api.volumes).toHaveBeenLastCalledWith([{ id: second, version: 7, volume: '2.2' }]);
  });

  it('异步保存防连点，正常业务错误保留草稿，版本冲突不重发', async () => {
    const { open, fill, inputs, panel, find, action, save } = await mount();
    await open(first);
    await fill(0, '1.25');
    let reject!: (error: unknown) => void;
    api.volumes.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      })
    );
    const post = action().onClick;
    const pending = post();
    await post();
    expect(api.volumes).toHaveBeenCalledOnce();
    reject({ code: 30006 });
    await pending;
    await settle();
    expect(inputs()[0]).toMatchObject({ value: '1.25', disabled: false });
    expect(action().disabled).toBe(false);
    api.volumes.mockRejectedValueOnce({ code: 30038 });
    await save();
    expect(action().disabled).toBe(true);
    expect(find('alert', panel())[0].props.message).toContain('款号资料已变化');
    await post();
    expect(api.volumes).toHaveBeenCalledTimes(2);
  });

  it('保存已完成而列表回读失败时明确提示，禁止旧版本重提', async () => {
    const { open, panel, find, fill, action, save } = await mount();
    await open(first);
    await fill(0, '1.25');
    api.page.mockRejectedValueOnce(new Error('network'));
    await save();
    expect(find('alert', panel())[0].props.message).toContain('体积已保存');
    expect(action().disabled).toBe(true);
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.success).not.toHaveBeenCalled();
    await action().onClick();
    expect(api.volumes).toHaveBeenCalledOnce();
  });

  it('新增审核状态后原行改为只读，不允许夹带已锁定行的值', async () => {
    const { open, fill, save, inputs, panel, find } = await mount();
    await open(first, second);
    await fill(0, '4');
    api.page.mockResolvedValueOnce({ data: { list: [{ ...row(first, 9, '4.0000'), approvedFlag: true }, row(second, 7, '2.1')], total: 2 } });
    await save();
    expect(inputs()[0].disabled).toBe(true);
    expect(find('form-item', panel())[0].props.help).toContain('已审核');
    await fill(0, '5');
    await fill(1, '6');
    api.page.mockResolvedValueOnce(page(row(first, 9, '4'), row(second, 10, '6')));
    await save();
    expect(api.volumes).toHaveBeenLastCalledWith([{ id: second, version: 7, volume: '6' }]);
  });

  it('体积校验先拦截，网络结果未明不继续提交', async () => {
    const { open, panel, find, fill, save, action } = await mount();
    await open(first);
    await fill(0, '1.00001');
    await save();
    expect(api.volumes).not.toHaveBeenCalled();
    await fill(0, '0.01');
    api.volumes.mockRejectedValueOnce(new Error('network'));
    await save();
    expect(find('alert', panel())[0].props.message).toContain('保存结果未知');
    expect(action().disabled).toBe(true);
    await action().onClick();
    expect(api.volumes).toHaveBeenCalledOnce();
  });

  it('回填过程中撤权不允许晚到的结果恢复敏感值或触发成功提示', async () => {
    const { open, panel, fill, action } = await mount();
    await open(first);
    await fill(0, '1.25');
    let finish!: (value: unknown) => void;
    api.page.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const post = action().onClick();
    await settle();
    staff.writable = false;
    staff.permissionVersion = 'b';
    await settle();
    expect(panel()).toBeUndefined();
    finish(page(row(first, 4, '1.25')));
    await post;
    expect(panel()).toBeUndefined();
    expect(api.reset).not.toHaveBeenCalled();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.detail).not.toHaveBeenCalled();
  });

  it('筛掉多条时同时最多补读三条，同 ID 旧版本或其他 ID 不可覆盖原记录', async () => {
    const source = ['1', '2', '3', '4', '5'];
    api.page.mockResolvedValueOnce(page(...source.map((id) => row(id, 1))));
    const { open, inputs, fill, action } = await mount();
    await open(...source);
    for (const index of source.keys()) await fill(index, '3');
    api.page.mockResolvedValueOnce(page());
    const releases: Array<() => void> = [];
    let active = 0,
      peak = 0;
    api.detail.mockImplementation(
      (id: string) =>
        new Promise((resolve) => {
          peak = Math.max(peak, ++active);
          releases.push(() => {
            active--;
            resolve({ data: row(id === '2' ? '6' : id, id === '1' ? 1 : 2, '3') });
          });
        })
    );
    const post = action().onClick();
    await settle();
    expect(api.detail).toHaveBeenCalledTimes(3);
    for (let i = 0; i < source.length; i++) {
      releases.shift()!();
      await settle();
    }
    await post;
    expect(peak).toBe(3);
    expect(inputs().map((field) => field.disabled)).toEqual([true, true, false, false, false]);
  });
});
