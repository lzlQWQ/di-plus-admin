import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Kind, Notice, NoticeOption } from '/@/api/business/notice/notice-model';
import DemandPicker from '../demand-picker.vue';

const api = vi.hoisted(() => ({ options: vi.fn(), warning: vi.fn(), info: vi.fn(), current: true }));
const denied = reactive(new Set<string>());
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.current }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, info: api.info } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.write.' + key),
  }),
}));
vi.mock('/@/api/business/notice/notice-api', () => ({ noticeApi: () => ({ options: api.options }) }));
vi.mock('/@/components/business/design/reference-table', () => ({ useReferenceAnchors: () => ({ visible: () => false, changed: vi.fn() }) }));
vi.mock('/@/components/business/mps/reference-columns', () => ({ useProductionReferences: () => ({ value: [] }) }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('batch') }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));

const source = '9007199254740993123', batch = '9007199254740993125';
const first = {
  value: source + '/34/56', label: '生产单 · 第1行 · 用料1', materialId: '456', materialIdLabel: '编号 · 用料',
  remaining: '0.00000011', unit: '米', color: '蓝', spec: '宽幅',
};
const second = { ...first, value: source + '/34/57', label: '生产单 · 第2行 · 用料1', remaining: '4' };
const third = { ...first, value: source + '/35/56', label: '生产单 · 第1行 · 用料2' };
let cleanup: () => void;
async function mount(values: Partial<Notice> = {}, kind: Kind = 'fabric') {
  const draft = reactive<Partial<Notice>>({ sourceType: 'plan', sourceId: source, sourceIdLabel: '生产单', warehouseId: '8', lines: [], ...values });
  const root = node('root');
  const add = vi.fn(), close = vi.fn();
  const app = renderer.createApp(DemandPicker, { draft, kind, onAdd: add, onClose: close });
  for (const tag of ['modal', 'space', 'input-search', 'button']) app.component('a-' + tag, container(tag));
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find(row => row.type === type)?.props;
  const table = () => find('table')!;
  const show = async (rows: NoticeOption[]) => { table().onRowsChange(rows); await settle(); };
  const select = async (...ids: string[]) => { table()['row-selection'].onChange(ids); await settle(); };
  return { draft, add, close, root, find, table, show, select };
}
afterEach(() => cleanup?.());
beforeEach(() => {
  vi.clearAllMocks();
  api.options.mockReset().mockResolvedValue({ data: [first, second, third] });
  denied.clear();
  api.current = true;
});

describe('领料通知的来源和可领量', () => {
  it.each(['style', 'stock'] as const)('独立来源 %s 保留真实长键和版本，只在选批时默认填写库存余量', async (sourceType) => {
    const value = sourceType + '/' + batch + '/0';
    const row = { ...first, value };
    api.options.mockResolvedValue({ data: [row] });
    const { table, add, find } = await mount({ sourceType, sourceId: sourceType === 'stock' ? '8' : source });
    expect(find('batch')).toBeUndefined();
    table()['custom-row'](row).onDblclick();
    await settle();
    expect(add.mock.calls[0][0][0]).toMatchObject({ demand: value, materialId: first.materialId });
    expect(add.mock.calls[0][0][0].quantity).toBe(sourceType === 'stock' ? first.remaining : undefined);
    expect(api.options).toHaveBeenLastCalledWith(expect.objectContaining({ warehouseId: '8', sourceType }));
  });

  it('原库存行已改版或被替换为同名款号行时不带回', async () => {
    const row = { ...first, value: 'stock/' + batch + '/0' };
    api.options.mockResolvedValueOnce({ data: [row] })
      .mockResolvedValueOnce({ data: [{ ...row, value: 'stock/' + batch + '/1' }] });
    const { table, add } = await mount({ sourceType: 'stock', sourceId: '8' });
    table()['custom-row'](row).onDblclick();
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalled();
    expect(table()['row-selection'].getCheckboxProps({ ...row, value: 'style/' + batch + '/1' }).disabled).toBe(true);
  });

  it('切换制单清除选择，确认前复核同一生产单、制单和明细，不提前修改原草稿', async () => {
    const { root, table, add, select, draft, find } = await mount();
    await select(first.value);
    api.options.mockResolvedValueOnce({ data: [second] });
    find('batch')!.onOptionChange(batch, '制单');
    await settle();
    expect(api.options).toHaveBeenLastCalledWith(expect.objectContaining({ sourceId: source, mpsId: batch, field: 'demand' }));
    expect(table()['row-selection'].selectedRowKeys).toEqual([]);
    expect(draft.mpsId).toBeUndefined();
    await select(second.value);
    api.options.mockResolvedValueOnce({ data: [second] }).mockResolvedValueOnce({ data: [{ value: batch, label: '制单' }] });
    await click(root, '带入所选');
    expect(add).toHaveBeenCalledWith([expect.objectContaining({ demand: second.value, quantity: '4' })], { id: batch, label: '制单' });
    expect(draft.lines).toHaveLength(0);
  });

  it('按同一订单 BOM 补选仅包含筛选内未加入的配码，不按物料名称合并', async () => {
    const { root, show, select, add, table, find } = await mount({ lines: [{ demand: third.value }] }, 'accessory');
    expect(find('batch')).toBeUndefined();
    await show([first, second, third]);
    await select(first.value);
    await click(root, '补选同一 BOM');
    expect(table()['row-selection'].selectedRowKeys).toEqual([first.value, second.value]);
    await click(root, '带入所选');
    expect(add.mock.calls[0][0]).toEqual([
      expect.objectContaining({ demand: first.value, quantity: '0.00000011' }),
      expect.objectContaining({ demand: second.value, quantity: '4' }),
    ]);
  });

  it('勾选当前待领不能带回表头筛选外、余额为零及错单的行', async () => {
    const missing = { ...first, remaining: '0', value: source + '/34/58' };
    const foreign = { ...first, value: '9/34/59' };
    api.options.mockResolvedValueOnce({ data: [first, second, third, missing, foreign] });
    const { root, show, add } = await mount();
    await show([second, missing, foreign]);
    await click(root, '勾选当前待领');
    await click(root, '带入所选');
    expect(add).toHaveBeenCalledWith([expect.objectContaining({ demand: second.value })], undefined);
  });

  it.each([
    [second], [first, first], [{ ...first, remaining: '0.0000001' }], [{ ...first, label: '已变更' }],
    [{ ...first, spec: '已改变' }], [{ ...first, materialId: '7' }],
  ].map(data => [data]))('原键缺失、重复或来源变化时整批取消 %j', async data => {
    const { root, select, add, table } = await mount();
    await select(first.value);
    api.options.mockResolvedValueOnce({ data });
    await click(root, '带入所选');
    expect(add).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledOnce();
    expect(table()['row-selection'].selectedRowKeys).toHaveLength(0);
  });

  it('旧制单请求晚到时不覆盖新制单，取消不写回来源', async () => {
    let done!: (value: { data: NoticeOption[] }) => void;
    api.options.mockImplementationOnce(() => new Promise(resolve => { done = resolve; }));
    const { table, root, find, draft, add, close } = await mount();
    api.options.mockResolvedValueOnce({ data: [second] });
    find('batch')!.onOptionChange(batch, '制单');
    await settle();
    done({ data: [first] });
    await settle();
    expect(table()['data-source']).toEqual([second]);
    await click(root, '取消');
    expect(close).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
    expect(draft.mpsId).toBeUndefined();
  });

  it('确认中双击只复核一次，撤权时关闭并丢弃迟到返回', async () => {
    const { table, close, add } = await mount();
    let done!: (reply: { data: NoticeOption[] }) => void;
    api.options.mockImplementationOnce(() => new Promise(resolve => { done = resolve; }));
    const open = table()['custom-row'](first).onDblclick;
    open();
    open();
    expect(api.options).toHaveBeenCalledTimes(2);
    denied.add('order:materialplan:transfer');
    done({ data: [first] });
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it('外协按原单行键双击，仍裁剪无权查看的规格且不显示生产制单', async () => {
    denied.add('noticeFabric.spec');
    const row = { ...first, value: '999' };
    api.options.mockResolvedValue({ data: [row] });
    const { root, table, add, find } = await mount({ sourceType: 'process' });
    expect(find('batch')).toBeUndefined();
    expect(content(root)).not.toContain('补选同一 BOM');
    table()['custom-row'](row).onDblclick();
    await settle();
    expect(add.mock.calls[0][0][0]).toMatchObject({ demand: '999', quantity: '0.00000011' });
    expect(add.mock.calls[0][0][0]).not.toHaveProperty('spec');
  });

  it('改变搜索词后仍复核所有已选项，未命中的旧选择不会被静默丢弃', async () => {
    const { root, find, add, select } = await mount();
    await select(first.value);
    const search = find('input-search')!;
    api.options.mockResolvedValueOnce({ data: [second] });
    search['onUpdate:value']('第二行');
    await search.onSearch();
    await settle();
    await select(second.value);
    await click(root, '带入所选');
    expect(api.options).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: undefined, sourceId: source }));
    expect(add.mock.calls[0][0]).toMatchObject([{ demand: first.value }, { demand: second.value }]);
  });

  it('制单复核时编号改变，取消整次带回并保留原表头', async () => {
    const { root, find, draft, add, close, select } = await mount();
    find('batch')!.onOptionChange(batch, '旧制单号');
    await settle();
    await select(first.value);
    api.options.mockResolvedValueOnce({ data: [first] }).mockResolvedValueOnce({ data: [{ value: batch, label: '新制单号' }] });
    await click(root, '带入所选');
    expect(close).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
    expect(draft.mpsId).toBeUndefined();
  });

  it('配码可领量过大时保留手工分批入口，不能自动截断或四舍五入', async () => {
    const large = { ...first, remaining: '12345678901234567.00000001' };
    api.options.mockResolvedValue({ data: [large] });
    const { root, add, select } = await mount();
    await select(first.value);
    await click(root, '带入所选');
    expect(add.mock.calls[0][0][0]).toMatchObject({ demand: first.value, remaining: large.remaining });
    expect(add.mock.calls[0][0][0]).not.toHaveProperty('quantity');
  });

  it('发料仓或来源切换时取消当前选择，撤销制单需求字段权后保留原订单路径', async () => {
    denied.add('mpsOrder.requiredQty');
    const { find, close, draft } = await mount();
    expect(find('batch')).toBeUndefined();
    expect(api.options).toHaveBeenCalledWith(expect.objectContaining({ sourceId: source, field: 'demand' }));
    draft.warehouseId = '98';
    await settle();
    expect(close).toHaveBeenCalledOnce();
  });

  it('制单已失权时不降级为原生产单总额度', async () => {
    denied.add('mpsOrder.requiredQty');
    const { close } = await mount({ mpsId: batch, mpsIdLabel: '制单' });
    expect(api.options).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it('来源已有 499 行时不得批量选择超过一行', async () => {
    const lines = Array.from({ length: 499 }, (_, index) => ({ demand: source + '/2/' + (index + 1) }));
    const { root, table, show } = await mount({ lines });
    await show([first, second]);
    await click(root, '勾选当前待领');
    expect(api.warning).toHaveBeenCalledOnce();
    expect(table()['row-selection'].selectedRowKeys).toHaveLength(0);
  });
});
