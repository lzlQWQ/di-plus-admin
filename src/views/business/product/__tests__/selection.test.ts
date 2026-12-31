import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, type Component } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Brand from '../brand/list.vue';
import Category from '../category/list.vue';
import Color from '../color/list.vue';
import ItemRoute from '../item-route/list.vue';
import SizeGroup from '../size-group/list.vue';
import Size from '../size-group/components/size/list.vue';
import Style from '../style/list.vue';

const state = vi.hoisted(() => {
  const data = ['A', 'B', 'C'].map((code, index) => ({ id: '9007199254740990' + index, code, name: code, version: index }));
  const show = vi.fn();
  const close = vi.fn(() => Promise.resolve(true));
  const opened = { open: false };
  const form = { default: { setup: () => () => null, methods: { showModal: show, requestClose: close }, data: () => ({ open: opened.open }) } };
  const detail = vi.fn((_id: string, open: () => unknown) => open());
  return { data, show, close, opened, form, detail };
});
vi.mock('/@/lib/axios', () => ({
  getRequest: async (path: string) => ({ data: path.endsWith('/page') ? { list: state.data, total: state.data.length } : state.data }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
const grants = reactive({ readable: true, add: false, formal: false });
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => grants.readable && (
      code.endsWith(':query') || (grants.formal && code === 'product:item:queryFormalItem') || (grants.add && code.endsWith(':add'))
    ),
    canViewField: () => grants.readable,
    canEditField: () => grants.add,
  }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: { setup: () => () => null, methods: { detail: state.detail } },
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/dispatch-preview.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/archive-import.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'record-table' }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: () => null }));
const route = vi.hoisted(() => ({ page: vi.fn(), close: vi.fn(), dirty: false }));
vi.mock('/@/api/business/product/item-route/item-route-api', () => ({ itemRouteApi: { queryItemPage: route.page } }));
vi.mock('../item-route/components/item-route-panel.vue', () => ({
  default: { ...container('route-panel'), methods: { hasUnsavedChanges: () => route.dirty, requestClose: route.close } },
}));
vi.mock('../brand/form.vue', () => state.form);
vi.mock('../category/form.vue', () => state.form);
vi.mock('../color/form.vue', () => state.form);
vi.mock('../style/form.vue', () => state.form);
vi.mock('../size-group/form.vue', () => state.form);
vi.mock('../size-group/components/size/form.vue', () => state.form);

async function mount(component: Component, props = {}) {
  const root = node('root');
  const app = renderer.createApp(component, props);
  for (const tag of ['form', 'row', 'form-item', 'input', 'space', 'button', 'card', 'pagination', 'alert', 'tag', 'result', 'checkbox', 'empty']) {
    app.component('a-' + tag, container(tag));
  }
  for (const icon of ['SearchOutlined', 'ReloadOutlined', 'PlusOutlined', 'ApartmentOutlined', 'OrderedListOutlined']) app.component(icon, () => null);
  app.mount(root);
  const table = () => all(root).find((n) => n.type === 'record-table')!.props;
  const button = () => all(root).find((n) => n.type === 'button' && content(n).trim() === '详情')!.props;
  const check = async (...codes: string[]) => { table().rowSelection.onChange(codes); await settle(); };
  const event = { detail: 1, target: {} };
  const point = async (row: typeof state.data[number]) => { table().customRow(row).onClick(event); await settle(); };
  const double = async (row: typeof state.data[number]) => { table().customRow(row).onDblclick(event); await settle(); };
  await settle();
  return { root, app, table, button, check, point, double };
}

beforeEach(() => {
  state.opened.open = false;
  grants.readable = true;
  grants.add = false;
  grants.formal = false;
});

describe('产品档案列表详情入口和公司联动', () => {
  it('只有基础查询权且未授任何款号阶段时，不得展示路线列表或请求款号', async () => {
    const calls = route.page.mock.calls.length;
    const { root, app } = await mount(ItemRoute);
    try {
      expect(all(root).find((n) => n.type === 'result')?.props.status).toBe('403');
      expect(all(root).some((n) => n.type === 'record-table' || n.type === 'route-panel')).toBe(false);
      expect(route.page).toHaveBeenCalledTimes(calls);
    } finally {
      app.unmount();
    }
  });

  it('款工艺路线按勾选数显示，取消离开保留原页与条数，确认翻页后清空', async () => {
    grants.formal = true;
    route.page.mockResolvedValueOnce({ data: { list: state.data, total: 52 } })
      .mockResolvedValueOnce({ data: { list: [state.data[1]], total: 52 } });
    const { root, app, table } = await mount(ItemRoute);
    try {
      const pager = () => all(root).find((n) => n.type === 'pagination')!.props;
      const badge = () => content(all(root).find((n) => n.props.class === 'record-count')!);
      const changePage = async () => {
        pager()['onUpdate:current']?.(2);
        pager()['onUpdate:pageSize']?.(20);
        await pager().onChange(2, 20);
        await settle();
      };
      const size = pager()['page-size'];
      expect(size).toBeGreaterThan(0);
      expect(badge()).toBe('已选 0 款');
      table()['row-selection'].onChange([state.data[0].id, state.data[2].id, '不在本页']);
      await settle();
      expect(badge()).toBe('已选 2 款');
      route.dirty = true;
      route.close.mockResolvedValueOnce(false);
      await changePage();
      expect(route.close).toHaveBeenCalledTimes(1);
      expect(pager()).toMatchObject({ current: 1, 'page-size': size, total: 52 });
      expect(badge()).toBe('已选 2 款');
      expect(route.page).toHaveBeenCalledTimes(1);
      route.close.mockImplementationOnce(async () => {
        route.dirty = false;
        return true;
      });
      await changePage();
      expect(pager()).toMatchObject({ current: 2, 'page-size': 20, total: 52 });
      expect(badge()).toBe('已选 0 款');
      expect(route.page).toHaveBeenLastCalledWith(expect.objectContaining({ pageNum: 2, pageSize: 20 }));
    } finally {
      route.dirty = false;
      app.unmount();
    }
  });

  it('工艺路线保存后当前款号不再命中左侧筛选条件，右侧仍留在原款号且不触发离开确认', async () => {
    grants.formal = true;
    route.page.mockResolvedValueOnce({ data: { list: state.data, total: 3 } })
      .mockResolvedValueOnce({ data: { list: [state.data[1]], total: 1 } });
    const { root, app, table } = await mount(ItemRoute);
    try {
      const panel = () => all(root).find((n) => n.type === 'route-panel')!.props;
      const [first, second] = state.data;
      table()['row-selection'].onChange([first.id, second.id]);
      await settle();
      expect(panel()['item-id']).toBe(first.id);
      await panel().onSaved();
      await settle();
      expect(panel()['item-id']).toBe(first.id);
      expect(table()['row-selection'].selectedRowKeys).toEqual([second.id]);
      expect(route.close).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });

  it('勾选另一行时取消离开或失去查询权，都不打开新记录', async () => {
    state.opened.open = true;
    const { root, app, check } = await mount(Brand);
    try {
      await check(state.data[1].id);
      state.close.mockResolvedValueOnce(false);
      await click(root, '详情');
      expect(state.close).toHaveBeenCalledOnce();
      expect(state.show).not.toHaveBeenCalled();
      state.close.mockImplementationOnce(async () => {
        grants.readable = false;
        return true;
      });
      await click(root, '详情');
      expect(state.close).toHaveBeenCalledTimes(2);
      expect(state.show).not.toHaveBeenCalled();
    } finally {
      app.unmount();
    }
  });
  it('勾选的分类作为新增下级的父级，多选不会误建根分类', async () => {
    grants.add = true;
    const { root, app, point, check } = await mount(Category);
    const [a, b, c] = state.data;
    try {
      await point(a);
      await check(b.id, c.id);
      const addChild = all(root).find((n) => n.type === 'button' && content(n).trim() === '新增下级')!.props;
      expect(addChild.disabled).toBe(true);
      await addChild.onClick();
      expect(state.show).not.toHaveBeenCalled();
      await check(b.id);
      await click(root, '新增下级');
      expect(state.show).toHaveBeenCalledExactlyOnceWith(undefined, { parentId: b.id });
    } finally {
      app.unmount();
    }
  });
  it.each([
    ['品牌', Brand, {}], ['款号分类', Category, {}], ['颜色分类', Category, { color: true }], ['颜色', Color, {}],
    ['尺码组', SizeGroup, {}], ['组内尺码', Size, { groupId: '123' }], ['款式', Style, {}],
  ] as const)('%s 只打开唯一目标，显式双击独立于勾选', async (_kind, component, props) => {
    const { root, app, button, point, check, double } = await mount(component, props);
    const [a, b, c] = state.data;
    try {
      expect(button().disabled).toBe(true);
      await check(b.id);
      await click(root, '详情');
      expect(state.detail).toHaveBeenLastCalledWith(b.id, expect.any(Function));
      expect(state.show).toHaveBeenLastCalledWith(expect.objectContaining({ id: b.id }));
      await point(a);
      await click(root, '详情');
      expect(state.show).toHaveBeenLastCalledWith(expect.objectContaining({ id: b.id }));
      await check(b.id, c.id);
      expect(button().disabled).toBe(true);
      await button().onClick();
      expect(state.detail).toHaveBeenCalledTimes(2);
      expect(state.show).toHaveBeenCalledTimes(2);
      await double(c);
      expect(state.show).toHaveBeenLastCalledWith(expect.objectContaining({ id: c.id }));
      expect(state.detail).toHaveBeenCalledTimes(2);
      await check();
      await point(a);
      await click(root, '详情');
      expect(state.show).toHaveBeenLastCalledWith(expect.objectContaining({ id: a.id }));
      expect(state.detail).toHaveBeenLastCalledWith(a.id, expect.any(Function));
    } finally {
      app.unmount();
    }
  });
});
