import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { renderer, all, container, node, content, settle } from '/@/test-utils/renderer';
import ScoreEvidence from '/@/views/business/srm/evidence/form.vue';
import SourceDetail from '/@/views/business/srm/evidence/components/source-detail.vue';

const get = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: get }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        attrs.open ? h('panel', attrs, [slots.default?.(), slots.footer?.({ close: attrs.onClose })]) : null,
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('grid'),
}));
vi.mock('/@/components/support/table-operator/index.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('operator'),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) } }));

const denied = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true,
  dynamicResources: new Set<string>(),
  permissionVersion: '1',
  hasPermission: (code: string) => !denied.has(code),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
});
const relationId = '9200000000000000001';
const row = { id: '9200000000000000002', sourceKind: 'FABRIC_PURCHASE', sourceId: '9200000000000000003' };
function mount(render: () => ReturnType<typeof h>) {
  const app = renderer.createApp({ render });
  for (const tag of [
    'button',
    'form',
    'row',
    'form-item',
    'range-picker',
    'space',
    'alert',
    'spin',
    'tabs',
    'tab-pane',
    'empty',
    'pagination',
    'descriptions',
    'descriptions-item',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  const root = node('root');
  app.mount(root);
  const find = (type: string) => all(root).find((el) => el.type === type);
  const show = async () => {
    find('button')!.props.onClick({ stopPropagation() {} });
    await settle();
  };
  return { root, show, find, app };
}
beforeEach(() => {
  denied.clear();
  user.dynamicResources.clear();
  user.permissionsReady = true;
  get.mockReset();
});
describe('评分证据选择与原单授权', () => {
  it('原单与实际命中的采购行分开查档，绝不拿同单其他行或证据行 ID 替代', async () => {
    user.dynamicResources.add('fabricPurchase');
    user.dynamicResources.add('materialItem');
    get.mockImplementation(async (path: string, params?: { ids: string }) => {
      if (path === '/admin/order/fabric-purchase/' + row.sourceId) {
        return { data: { id: row.sourceId, orderNo: 'FP1', lines: [
          { id: '5', itemId: '111', itemName: '其他物料' }, { id: row.id, itemId: '222', itemName: '指定面料' },
        ] } };
      }
      return { data: {
        columns: [{ code: 'ext_batch', label: '批号' }],
        rows: [{ id: params?.ids, values: { ext_batch: '批次' + params?.ids } }],
      } };
    });
    const { root, app } = mount(() => h(SourceDetail, { row }));
    await settle();
    await settle();
    expect(get).toHaveBeenCalledWith('/admin/pageFields/fabricPurchase/references', { view: 'detail', ids: row.sourceId });
    expect(get).toHaveBeenCalledWith('/admin/pageFields/materialItem/references', { view: 'detail', ids: '222' });
    expect(content(root)).toContain('批次222');
    expect(content(root)).not.toContain('批次111');
    denied.add('srmEvidence.sourceNo');
    await settle();
    expect(content(root)).not.toContain('批次');
    app.unmount();
  });
  it('未加载授权、缺动作或缺证据字段时不发请求', async () => {
    user.permissionsReady = false;
    const { root, app } = mount(() => h(ScoreEvidence, { relationId, itemCode: 'jq' }));
    expect(content(root)).toBe('');
    user.permissionsReady = true;
    denied.add('srm:relation:query');
    await settle();
    expect(content(root)).toBe('');
    denied.clear();
    for (const key of ['cutoff', 'rows', 'sampleCount', 'summary', 'exclusion']) denied.add('srmEvidence.' + key);
    await settle();
    expect(content(root)).toBe('');
    expect(get).not.toHaveBeenCalled();
    app.unmount();
  });
  it('按项目打开对应证据，跳过无权列，空样本不补零，日期清空或超期拦截', async () => {
    denied.add('srmEvidence.sourceNo');
    denied.add('srmEvidence.summary');
    get.mockResolvedValue({
      data: [
        { kind: 'QUALITY', title: '质量', sampleCount: 42 },
        { kind: 'DELIVERY', title: '交付', sampleCount: null, exclusion: '缺少可靠样本', summary: '隐藏依据', rows: [row] },
      ],
    });
    const { root, show, find, app } = mount(() => h(ScoreEvidence, { relationId, itemCode: 'jq' }));
    await show();
    expect(get).toHaveBeenCalledWith('/admin/srm/evidence', expect.objectContaining({ relationId }));
    expect(content(root)).toContain('缺少可靠样本');
    expect(content(root)).not.toMatch(/有效样本|隐藏依据/);
    expect(find('grid')?.props.columns.map((c: { dataIndex: string }) => c.dataIndex)).not.toContain('sourceNo');
    for (const range of [null, ['2024-01-01', '2025-01-01']]) {
      find('range-picker')!.props.onChange(null, range);
      find('form')!.props.onSubmit({ preventDefault() {} });
      await settle();
      expect(find('alert')?.props.message).toContain('366');
    }
    expect(get).toHaveBeenCalledTimes(1);
    find('range-picker')!.props.onChange(null, ['2024-01-01', '2024-12-31']);
    find('form')!.props.onSubmit({ preventDefault() {} });
    await settle();
    expect(get).toHaveBeenLastCalledWith('/admin/srm/evidence', { relationId, dateStart: '2024-01-01', dateEnd: '2024-12-31' });
    app.unmount();
  });
  it('换组合后迟到的旧样本不覆盖当前结果，撤权清空详情', async () => {
    const input = reactive({ relationId, itemCode: 'scjg' });
    let resolve!: (result: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    get.mockResolvedValueOnce({ data: [{ kind: 'PRICE', title: '价格', summary: '新组合', sampleCount: 1 }] });
    const { root, show, app } = mount(() => h(ScoreEvidence, { ...input }));
    await show();
    input.relationId = '9200000000000000004';
    await settle();
    await show();
    resolve({ data: [{ kind: 'PRICE', title: '价格', summary: '旧组合' }] });
    await settle();
    expect(content(root)).toContain('新组合');
    expect(content(root)).not.toContain('旧组合');
    denied.add('srm:evidence:query');
    await settle();
    expect(content(root)).toBe('');
    app.unmount();
  });
  it('查询失败显示错误且保留重查入口，查看权受限时不在标题补回供方', async () => {
    denied.add('srmScore.archiveName');
    get.mockRejectedValueOnce(new Error('request failed'));
    get.mockResolvedValueOnce({ data: [{ kind: 'PRICE', title: '价格', sampleCount: 1 }] });
    const { root, show, find, app } = mount(() => h(ScoreEvidence, { relationId, itemCode: 'sjjg', archiveName: '隐藏供方', categoryName: '网纱' }));
    await show();
    expect(find('alert')!.props.message).toContain('查询失败');
    expect(content(root)).toContain('网纱');
    expect(content(root)).not.toContain('隐藏供方');
    find('form')!.props.onSubmit({ preventDefault() {} });
    await settle();
    expect(content(root)).toContain('有效样本 1');
    app.unmount();
  });
  it('切换原单丢弃过期响应，未登记的来源不会拼接成新请求', async () => {
    let resolve!: (value: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    const current = reactive({ ...row, sourceKind: 'schedule' });
    const { root, app } = mount(() => h(SourceDetail, { row: { ...current } }));
    await settle();
    current.sourceKind = 'unknown';
    await settle();
    resolve({ data: { id: row.sourceId, number: '旧单编号' } });
    await settle();
    expect(get).toHaveBeenCalledTimes(1);
    expect(content(root)).not.toContain('旧单编号');
    app.unmount();
  });
  it('采购仅展示对应原单行，按字段过滤并保持小数精度', async () => {
    denied.add('fabricPurchaseLine.receivedQty');
    get.mockResolvedValue({
      data: {
        id: row.sourceId,
        orderNo: '001',
        lines: [
          { id: '5', itemName: '其他物料' },
          { id: row.id, itemName: '目标物料', receivedQty: '8888', quantity: '1.23456789012345678000' },
        ],
      },
    });
    const { root, app } = mount(() => h(SourceDetail, { row }));
    await settle();
    expect(get).toHaveBeenCalledWith('/admin/order/fabric-purchase/' + row.sourceId);
    expect(content(root)).toContain('目标物料');
    expect(content(root)).toContain('1.23456789012345678');
    expect(content(root)).not.toMatch(/其他物料|8888/);
    app.unmount();
  });
  it('从本页选中价格档位，详情按原主键复查，零价可见且不带出无权字段', async () => {
    const price = { ...row, sourceKind: 'MATERIAL_PRICING', source: '物料采购价' };
    denied.add('materialPricing.spec');
    get.mockResolvedValueOnce({ data: [{ kind: 'PRICE', title: '价格', rows: [price] }] });
    get.mockResolvedValueOnce({ data: { id: price.sourceId, spec: '无权规格', price: '0.000', validFrom: '2026-05-23' } });
    const { root, show, find, app } = mount(() => h(ScoreEvidence, { relationId, itemCode: 'sjjg' }));
    await show();
    const grid = find('grid')!;
    grid.props.onRowsChange([price]);
    await settle();
    grid.props.customRow(price).onDblclick({});
    await settle();
    expect(get).toHaveBeenLastCalledWith('/admin/material/pricing/' + price.sourceId);
    expect(content(root)).toContain('2026-05-23');
    expect(all(root).some((el) => el.type === 'descriptions-item' && el.props.label === '采购单价' && content(el) === '0')).toBe(true);
    expect(content(root)).not.toContain('无权规格');
    app.unmount();
  });
  it('无明细依据权限时隐藏派生值和原始条数，不将空数组展示为零', async () => {
    denied.add('srmEvidence.detail');
    get.mockResolvedValueOnce({ data: [{ kind: 'QUALITY', title: '质量', rows: [], summary: '隐藏统计', sampleCount: 3, exclusion: '无权查看' }] });
    const { root, show, find, app } = mount(() => h(ScoreEvidence, { relationId, itemCode: 'zl' }));
    await show();
    expect(content(root)).toContain('无权查看');
    expect(content(root)).not.toMatch(/隐藏统计|有效样本/);
    expect(find('pagination')).toBeUndefined();
    app.unmount();
  });
  it.each([
    ['order', '/admin/sample/order/'],
    ['review', '/admin/sample/review/'],
    ['schedule', '/admin/sample/schedule/'],
    ['FabricQuality', '/admin/supply/FabricQuality/'],
    ['AccessoryQuality', '/admin/supply/AccessoryQuality/'],
    ['Quality', '/admin/supply/Quality/'],
    ['material', '/admin/cooperation/material/'],
    ['process', '/admin/cooperation/process/'],
    ['buy', '/admin/cooperation/buy/'],
    ['payout', '/admin/finance/payout/'],
  ])('按 %s 类型核对原单，不依赖名称', async (sourceKind, path) => {
    get.mockResolvedValueOnce({ data: { id: row.sourceId, number: '000152', status: 'APPROVED' } });
    const { root, app } = mount(() => h(SourceDetail, { row: { ...row, sourceKind } }));
    await settle();
    expect(get.mock.calls[0][0]).toBe(path + row.sourceId);
    expect(content(root)).toContain('000152');
    app.unmount();
  });
  it.each(['srmEvidence.sourceNo', 'order:fabricpurchase:query', 'material:item:query'])('缺 %s 权限不查原单', async (key) => {
    denied.add(key);
    const { app } = mount(() => h(SourceDetail, { row }));
    await settle();
    expect(get).not.toHaveBeenCalled();
    app.unmount();
  });
});
