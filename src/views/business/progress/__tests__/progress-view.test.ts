import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { defineComponent, h, ssrContextKey, reactive } from 'vue';
import * as runtime from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { ProgressRow } from '/@/api/business/progress/progress-model';
import BatchGrid from '/@/components/business/report-note/batch-grid.vue';
import List from '../list.vue';
import Detail from '../form.vue';

const api = vi.hoisted(() => ({
  page: vi.fn(),
  detail: vi.fn(),
  history: vi.fn(),
  review: vi.fn(),
  unreview: vi.fn(),
  remark: vi.fn(),
  closeLine: vi.fn(),
  reply: vi.fn(),
  exportExcel: vi.fn(),
  push: vi.fn(),
  denied: new Set<string>(),
}));
vi.mock('/@/api/business/progress/progress-api', () => ({ progressApi: api }));
vi.mock('/@/components/business/report-note/index.vue', () => ({ default: () => null }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn() }));
vi.mock('/@/api/business/order/order-api', () => ({ statusNames: { APPROVED: '已审核' } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn() },
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  ArrowLeftOutlined: () => null,
  ReloadOutlined: () => null,
  SearchOutlined: () => null,
  DownloadOutlined: () => null,
}));
vi.mock('/@/components/business/design/source-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => !api.denied.has(code),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn(), push: api.push }), useRoute: () => route }));
const route = reactive({ path: '/business/progress/list', query: {} as { orderId?: string } });
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({
        requestClose: () => {
          if (attrs.open) (attrs.onClose as () => void)();
          return true;
        },
      });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.({ close: () => attrs.onClose })] : []);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () => {
        const rows = (attrs.dataSource || attrs['data-source']) as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string }[];
        return h(
          'table',
          attrs,
          [slots.action?.(), ...rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column, text: record[column.dataIndex] })))]
        );
      },
  }),
}));
function client(component: unknown, path: string) {
  const target = component as Record<string, unknown>;
  if (target.render || !target.ssrRender) return;
  const filename = fileURLToPath(new URL(path, import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  target.render = new Function('Vue', rendered.code)(runtime);
}
client(List, '../list.vue');
client(Detail, '../form.vue');
client(BatchGrid, '../../../../components/business/report-note/batch-grid.vue');
const first: ProgressRow = {
  id: '9007199254741901',
  orderNo: 'FP-001',
  remark1: '待确认',
  itemName: '纯棉面料',
  quantity: '50.000000',
  netQty: '49.99999989',
  pendingQty: '0.00000011',
  canOperate: true,
  reviewed: false,
  version: 3,
  revision: 0,
};
const second = { ...first, id: '9007199254741902', orderNo: 'FP-002' };
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  route.query = {};
  api.page.mockResolvedValue({ data: { total: 2, list: [first, second] } });
  api.detail.mockResolvedValue({ data: { ...first, traces: [{ id: '20', kind: 'Receipt', number: 'RC-01', quantity: '50.000000' }] } });
  api.history.mockResolvedValue({ data: [{ revision: 1, action: 'REVIEW', operatorName: '张三' }] });
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});
async function mount() {
  const app = renderer.createApp(List);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'spin',
    'row',
    'form',
    'form-item',
    'button',
    'space',
    'tag',
    'radio-group',
    'radio-button',
    'input',
    'input-number',
    'modal',
    'alert',
    'empty',
    'select',
    'select-option',
    'checkbox',
    'range-picker',
    'card',
    'tabs',
    'tab-pane',
    'textarea',
    'typography-text',
    'pagination',
  ])
    app.component('a-' + name, container('a-' + name));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!;
  const select = async (rows: ProgressRow[]) => {
    find('table').props.rowSelection.onChange(rows.map((r) => r.id));
    await settle();
  };
  return { root, find, select };
}

it('两条采购行可共用结案说明，提交前保留双版本和字符串主键', async () => {
  const { root, find, select } = await mount();
  await select([first, second]);
  await click(root, '采购行结案');
  await settle();
  find('a-textarea').props['onUpdate:value'](' 供应商无法再供 ');
  await find('a-modal').props.onOk();
  expect(api.closeLine).toHaveBeenCalledWith([first, second].map(({ id }) => ({ id, version: 3, revision: 0, lineCloseReason: '供应商无法再供' })));
});
it('登记回复超时默认两天，未填扣分不传空字符串', async () => {
  const { root, find, select } = await mount();
  await select([first]);
  await click(root, '登记回复超时');
  await settle();
  await find('a-modal').props.onOk();
  expect(api.reply).toHaveBeenCalledWith([{ id: first.id, version: 3, revision: 0, replyOverDays: 2 }]);
});

it('点击单号进入详情，保留小数和追溯，切换页签才加载历史', async () => {
  const { root, find } = await mount();
  expect(content(root)).toContain('0.00000011');
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(api.detail).toHaveBeenCalledWith(first.id);
  expect(api.history).not.toHaveBeenCalled();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  expect(content(find('panel'))).toContain('RC-01');
  find('a-tabs').props['onUpdate:activeKey']('history');
  await settle();
  expect(api.history).toHaveBeenCalledWith(first.id);
  expect(content(find('panel'))).toContain('张三');
});
it('批量跟进整表同时显示，交错填写保留原始行，只发送有改动的字段及双版本', async () => {
  const { root, find, select } = await mount();
  await select([first, second]);
  await click(root, '跟进备注');
  expect(api.detail).not.toHaveBeenCalled();
  const editors = () => all(find('panel')).filter((el) => el.type === 'a-textarea').map((el) => el.props);
  expect(editors()).toHaveLength(10);
  expect(content(find('panel'))).toContain('FP-001');
  expect(content(find('panel'))).toContain('FP-002');
  expect(content(find('panel'))).toContain('欠交 0.00000011');
  expect(content(find('panel'))).not.toMatch(/上一条|下一条/);
  expect(editors()[0].maxlength).toBe(500);
  expect(editors()[0]['aria-label']).toContain('未交原因');
  editors()[0]['onUpdate:value']('延期');
  editors()[5]['onUpdate:value']('');
  editors()[1]['onUpdate:value']('追货\n跟单');
  await settle();
  expect(first.remark1).toBe('待确认');
  expect(second.remark1).toBe('待确认');
  expect(editors()[0].value).toBe('延期');
  expect(content(find('panel'))).toContain('已修改 2 条');
  const grid = all(find('panel')).find((el) => el.type === 'table')!;
  grid.props.onLocalRows([second]);
  await settle();
  expect(content(find('panel'))).toContain('含筛选隐藏的 1 条');
  await click(root, '保存备注');
  expect(api.remark).toHaveBeenCalledWith([
    { id: first.id, version: 3, revision: 0, remark1: '延期', remark2: '追货\n跟单' },
    { id: second.id, version: 3, revision: 0, remark1: '' },
  ]);
  expect(api.page).toHaveBeenCalledTimes(2);
});
it('批量跟进的空备注与恢复原值不算修改，保存时跳过未改的采购行', async () => {
  const { root, find, select } = await mount();
  await select([first, second]);
  await click(root, '跟进备注');
  const editors = all(find('panel')).filter((el) => el.type === 'a-textarea');
  const save = all(find('panel')).find((el) => el.type === 'a-button' && content(el).trim() === '保存备注')!;
  expect(save.props.disabled).toBe(true);
  editors[1].props['onUpdate:value']('');
  editors[0].props['onUpdate:value']('更新');
  await settle();
  expect(save.props.disabled).toBe(false);
  editors[0].props['onUpdate:value'](first.remark1);
  await settle();
  expect(save.props.disabled).toBe(true);
  await save.props.onClick();
  expect(api.remark).not.toHaveBeenCalled();
  editors[9].props['onUpdate:value']('末行补充');
  await settle();
  await click(root, '保存备注');
  expect(api.remark).toHaveBeenCalledWith([{ id: second.id, version: 3, revision: 0, remark5: '末行补充' }]);
});
it('批量混选按各自来源隐藏受限信息，只读备注保留原文，无查看权的列不渲染', async () => {
  const lines = [{ ...first, accessoryFlag: false, spec: '准看规格' }, { ...second, accessoryFlag: true, spec: '隐藏规格' }];
  api.page.mockResolvedValueOnce({ data: { total: 2, list: lines } });
  api.denied.add('accessoryPurchaseLine.spec');
  api.denied.add('write:purchaseProgress.remark1');
  api.denied.add('purchaseProgress.remark2');
  const { root, find, select } = await mount();
  await select(lines);
  await click(root, '跟进备注');
  const panel = find('panel');
  expect(content(panel)).toContain('准看规格');
  expect(content(panel)).not.toContain('隐藏规格');
  expect(content(panel)).toContain('待确认');
  const editors = all(panel).filter((el) => el.type === 'a-textarea');
  expect(editors).toHaveLength(6);
  expect(editors[0].props['aria-label']).toContain('承诺交期说明');
});
it('勾选复核使用版本和主键，成功后清空选择', async () => {
  const { root, select } = await mount();
  await select([second]);
  await click(root, '复核');
  expect(api.review).toHaveBeenCalledWith([{ id: second.id, version: 3, revision: 0 }]);
  expect(content(root)).toContain('已选 0 条');
});
it('无权备注和历史不显示，不影响其余字段', async () => {
  api.denied.add('purchaseProgress.remark1');
  api.denied.add('order:purchaseprogress:history');
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(content(root)).not.toContain('待确认');
  expect(all(find('panel')).some((el) => el.props.tab === '复核记录')).toBe(false);
  expect(api.history).not.toHaveBeenCalled();
});
it('导出只使用已查询条件；切换到另一个来源或退出来源时不沿用原单', async () => {
  route.query = { orderId: first.id };
  const { root, find } = await mount();
  find('a-input').props['onUpdate:value']('未点击查询');
  await settle();
  await click(root, '导出');
  expect(api.exportExcel.mock.calls[0][0]).toMatchObject({ orderId: first.id });
  expect(api.exportExcel.mock.calls[0][0].keyword).toBeUndefined();
  route.query = { orderId: second.id };
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBe(second.id);
  route.query = {};
  await settle();
  expect(api.page.mock.lastCall?.[0].orderId).toBeUndefined();
});

it('停靠详情中切换来源先关闭详情，再按新单查询', async () => {
  route.query = { orderId: first.id };
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  expect(find('panel').props.open).toBe(true);
  route.query = { orderId: second.id };
  await settle();
  expect(find('panel').props.open).toBe(false);
  expect(api.page.mock.lastCall?.[0].orderId).toBe(second.id);
});
it('单号穿透用对应单据主键，不用行号或可重复的文本', async () => {
  const orderId = '9007199254741997',
    deliveryId = '9007199254741998';
  api.detail.mockResolvedValue({
    data: { ...first, orderId, accessoryFlag: false, traces: [{ kind: 'FabricDelivery', number: 'DN-1', id: deliveryId }] },
  });
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  await click(root, '查看采购单');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/order/fabric-purchase/list', query: { usageId: orderId } });
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  await click(root, 'DN-1');
  expect(api.push).toHaveBeenLastCalledWith({ path: '/business/supply/fabric-delivery/list', query: { usageId: deliveryId } });
});
it.each(['Receipt', 'Quality', 'Inbound', 'Reject', 'Return', 'Transit'])('从追溯跳转到 %s 原单', async (kind) => {
  api.detail.mockResolvedValue({ data: { ...first, traces: [{ kind, id: second.id, number: 'ST-1' }] } });
  const { root, find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  await click(root, 'ST-1');
  expect(api.push).toHaveBeenCalledWith({ path: '/business/supply/' + kind.toLowerCase() + '/list', query: { usageId: second.id } });
});
it('撤销收货查询权限时不提供跳转', async () => {
  api.denied.add('supply:receipt:query');
  const { find } = await mount();
  await find('a').props.onClick({ stopPropagation: vi.fn() });
  await settle();
  find('a-tabs').props['onUpdate:activeKey']('traces');
  await settle();
  expect(all(find('panel')).some((el) => el.type === 'a' && content(el) === 'RC-01')).toBe(false);
});
