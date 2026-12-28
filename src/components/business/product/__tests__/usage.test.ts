import { createMemoryHistory, createRouter, routerKey } from 'vue-router';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';
import * as vue from 'vue';
import { defineComponent, h, reactive, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { queryUsage, type UsageSource } from '/@/api/business/product/usage-api';
import ArchiveUsage from '../archive-usage.vue';
import { availableUsage, usageColumns, usageLocation } from '../usage';
import { useUsageLink } from '../usage-link';

const mocks = vi.hoisted(() => ({ getRequest: vi.fn(), info: vi.fn(), captureError: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.getRequest }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: mocks.captureError } }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => true,
  isStaleSessionError: () => false,
}));
vi.mock('ant-design-vue', () => ({ message: { info: mocks.info }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('@ant-design/icons-vue', () => ({ ArrowLeftOutlined: 'back', ReloadOutlined: 'refresh' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'record-table' }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: 'operator' }));
vi.mock('/@/components/business/stock/components/report-table.vue', () => ({
  __esModule: true,
  default: defineComponent({ setup: (_, { attrs }) => () => h('stock-events', attrs) }),
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const deny = reactive(new Set<string>());
const user = {
  permissionsReady: true,
  hasPermission: (code: string) => !deny.has(code),
  canViewField: (resource: string, key: string) => !deny.has(resource + '.' + key),
};
const id = '9012345678901234567';
const record = { data: { columns: ['code', 'date'], list: [{ id, code: 'MO1' }], total: 1 } };
const cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  deny.clear();
  mocks.getRequest.mockResolvedValue(record);
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

function routerForTest() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:any(.*)*', component: defineComponent(() => () => h('main')) }],
  });
}

async function mount(source: UsageSource = 'productItem', blocked = false) {
  const component: Record<string, unknown> = ArchiveUsage;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL('../archive-usage.vue', import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'archive-usage' });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: 'archive-usage',
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(vue);
  }
  const root = node('root');
  const app = renderer.createApp(ArchiveUsage, { source, recordId: id, blocked });
  const router = routerForTest();
  const push = vi.spyOn(router, 'push');
  app.provide(routerKey, router);
  app.provide(vue.ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-alert', 'a-empty', 'a-spin', 'a-pagination']) app.component(name, container(name));
  app.mount(root);
  cleanup.push(() => app.unmount());
  await settle();
  const table = () => all(root).find((el) => el.type === 'record-table');
  const open = async () => {
    const props = table()!.props;
    props.customRow(props['data-source'][0], 0).onDblclick({ target: { closest: () => false } });
    await settle();
  };
  return { root, table, open, push };
}

describe('款号与面辅料的使用记录', () => {
  it('查询权、单独的使用记录权限、编码与名称缺一不可，面料和辅料不能借权', () => {
    for (const key of ['material:item:query', 'material:item:usage', 'materialItem.code', 'materialItem.name']) {
      deny.add(key);
      expect(availableUsage('materialItem', user)).toEqual([]);
      expect(availableUsage('materialAccessory', user)).toContain('accessoryPurchase');
      deny.clear();
    }
    deny.add('productItem.skus');
    deny.add('order:productionorder:query');
    expect(availableUsage('productItem', user)).not.toContain('productPrice');
    expect(availableUsage('productItem', user)).not.toContain('productBarcode');
    expect(availableUsage('materialItem', user)).not.toContain('materialPlan');
    expect(availableUsage('materialItem', user)).not.toContain('productionOrder');
    for (const target of ['cooperationProcess', 'stockSale', 'stockSalereturn', 'stockAllocate']) {
      expect(availableUsage('productItem', user)).toContain(target);
      deny.add(target + '.lines');
      expect(availableUsage('productItem', user)).not.toContain(target);
    }
    deny.add('basicWarehouse.name');
    deny.add('productItem.materials');
    deny.add('fabricPurchaseLine.itemId');
    expect(availableUsage('productItem', user)).not.toContain('stockFinished');
    expect(availableUsage('materialItem', user)).not.toContain('productItem');
    expect(availableUsage('materialItem', user)).not.toContain('fabricPurchase');
    expect(() =>
      queryUsage('materialAccessory', id, { target: 'fabricPurchase', pageNum: 1, pageSize: 10 }, { generation: 1, token: '', loginStamp: '' })
    ).toThrow();
    expect(mocks.getRequest).not.toHaveBeenCalled();
  });
  it('按服务端列白名单展示，不根据行值推断权限，保留目标标识原文', () => {
    expect(usageColumns('productPrice', ['date', 'name', 'amount']).map((c) => c.title)).toEqual(['品牌', '生效日期', '出货价']);
    expect(usageColumns('stockFinished', ['quantity', 'code']).map((c) => c.title)).toEqual(['批次', '实存']);
    expect(usageLocation('materialPlan', id)).toEqual({ path: '/business/order/material-plan/list', query: { orderId: id } });
  });
  it.each(['materialItem', 'materialAccessory', 'productItem'] as const)('%s 按自身路由独立分页且可精确打开原单', async (source) => {
    const { table, open, push } = await mount(source);
    const prefix = { materialItem: 'material/item', materialAccessory: 'material/accessory', productItem: 'product/item' }[source];
    const target = source === 'productItem' ? 'productionOrder' : 'productItem';
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      '/admin/' + prefix + '/' + id + '/usage',
      expect.objectContaining({ target, pageNum: 1 }),
      expect.anything()
    );
    expect(table()!.props.columns.map((c: { dataIndex: string }) => c.dataIndex)).toEqual(['code', 'date']);
    await open();
    expect(push).toHaveBeenCalledWith(usageLocation(target, id));
  });
  it('切换目标后忽略旧请求，并在源权限撤回时清除结果', async () => {
    let release!: (value: typeof record) => void;
    mocks.getRequest.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    const { root, table } = await mount();
    mocks.getRequest.mockResolvedValueOnce({ data: { columns: ['name'], list: [{ id: '2', name: 'BOM' }], total: 1 } });
    await click(root, 'BOM 版本');
    release(record);
    await settle();
    expect(table()!.props['data-source']).toEqual([{ id: '2', name: 'BOM' }]);
    deny.add('product:item:usage');
    await settle();
    expect(table()).toBeUndefined();
    expect(content(root)).not.toContain('BOM 版本');
  });
  it('库存钻取复用流水并携带精确批次键，仓库撤权后立即移除', async () => {
    const { root, open, push } = await mount();
    await click(root, '成品库存台账');
    await open();
    const events = () => all(root).find((el) => el.type === 'stock-events');
    await vi.waitFor(() => expect(events()?.props['parent-id']).toEqual(id));
    expect(push).not.toHaveBeenCalled();
    expect(content(root)).toContain('返回批次列表');
    deny.add('basic:warehouse:query');
    await settle();
    expect(events()).toBeUndefined();
    expect(content(root)).not.toContain('成品库存台账');
  });
  it('读取失败后可以刷新，换页沿用当前来源，缺少单头权限时清空明细', async () => {
    mocks.getRequest.mockRejectedValueOnce(new Error('read failed'));
    const { root, table } = await mount();
    expect(table()).toBeUndefined();
    expect(mocks.captureError).toHaveBeenCalled();
    mocks.getRequest.mockResolvedValue({ data: { ...record.data, total: 77 } });
    await click(root, '刷新');
    const pager = all(root).find((el) => el.type === 'a-pagination')!;
    pager.props.onChange(2, pager.props['page-size']);
    await settle();
    expect(mocks.getRequest).toHaveBeenLastCalledWith(
      '/admin/product/item/' + id + '/usage',
      expect.objectContaining({ target: 'productionOrder', pageNum: 2 }),
      expect.anything()
    );
    deny.add('productionOrder.orderNo');
    await settle();
    expect(content(root)).not.toContain('生产订单');
  });
  it('未保存的档案不能被跳转替换，缺少关联字段权不开放明细', async () => {
    const { root, push, open, table } = await mount('productItem', true);
    await open();
    expect(push).not.toHaveBeenCalled();
    expect(mocks.info).toHaveBeenCalled();
    mocks.getRequest.mockResolvedValueOnce({ data: { ...record.data, columns: [] } });
    await click(root, 'BOM 版本');
    expect(table()).toBeUndefined();
  });
  it('激活目标列表且加载完成才消费主键一次，拒绝非法主键，保留其它查询条件', async () => {
    const router = routerForTest();
    const open = vi.fn().mockResolvedValue(false);
    const loading = ref(true);
    await router.push({ path: '/business/product/item/list', query: { usageId: id, keep: '1' } });
    const app = renderer.createApp(
      defineComponent({
        setup() {
          useUsageLink('productItem', () => loading.value, open);
          return () => h('div');
        },
      })
    );
    app.provide(routerKey, router);
    app.mount(node('root'));
    cleanup.push(() => app.unmount());
    await settle();
    expect(open).not.toHaveBeenCalled();
    loading.value = false;
    await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith(id));
    expect(router.currentRoute.value.query).toEqual({ keep: '1' });
    expect(mocks.info).toHaveBeenCalledTimes(1);
    await router.push('/business/product/item/list?usageId=21a');
    await router.push('/business/product/price/list?usageId=12');
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
  });
});
