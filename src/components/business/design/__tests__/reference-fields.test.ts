import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive, ref } from 'vue';
import { content, node, renderer, settle } from '/@/test-utils/renderer';
import { useReferenceFields } from '../reference-fields';
import ReferenceValues from '../reference-values.vue';
import SourceFields from '../source-fields.vue';
import { modules } from '../modules';
import { published } from '../published';

const api = vi.hoisted(() => ({ get: vi.fn(), session: 1 }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ generation: api.session }),
  isCurrentSession: ({ generation }: { generation: number }) => generation === api.session,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const user = reactive({
  dynamicResources: new Set<string>(),
  permissionsReady: true,
  permissionVersion: '',
  fieldPermissionMap: new Map<string, boolean>(),
  operations: new Set<string>(),
  hasPermission(op: string): boolean { return this.operations.has(op); },
  canViewField(resource: string, code: string): boolean { return this.fieldPermissionMap.get(resource + ':' + code) === true; },
});
type Size = { sizeId?: string; code?: string };
const testRows = ref<Size[]>([]);
const enabled = ref(true);
const source = ref('productSize');
const answer = (ids = '14', label = '测试', text = '正码') => ({
  data: {
    columns: [{ code: 'ext_12', label }],
    rows: ids.split(',').filter(Boolean).map(id => ({ id, values: { ext_12: text + id } })),
  },
});
let scope = effectScope();
function size(slot = 'size', view: 'list' | 'detail' = 'list', completeRows = false) {
  return scope.run(() => useReferenceFields<Size>({
    source: () => source.value, label: '尺码', slot, view, completeRows, rows: () => testRows.value, id: row => row.sizeId, enabled: () => enabled.value,
  }))!;
}
beforeEach(() => {
  scope = effectScope();
  source.value = 'productSize';
  testRows.value = [{ sizeId: '14', code: 'M14' }];
  enabled.value = true;
  user.operations = new Set(['product:sizeGroup:query']);
  user.dynamicResources = new Set(['productSize']);
  user.fieldPermissionMap = new Map([['productSize:ext_12', true]]);
  user.permissionVersion = 'a';
  user.permissionsReady = true;
  api.session = 1;
  api.get.mockReset().mockImplementation((_path: string, query: { ids?: string }) => Promise.resolve(answer(query.ids || '')));
});
afterEach(() => { scope.stop(); published.value = {}; });

describe('档案引用动态列', () => {
  it('同名业务字段、历史行值与当前档案分开，来源撤权后旧回调立即失效', async () => {
    const row = { sizeId: '14', code: '历史尺码', rowExtensions: { ext_12: ['单据旧值'] } };
    testRows.value = [row];
    api.get.mockResolvedValueOnce(answer('14', '尺码', '当前档案'));
    const state = size('code');
    await settle();
    const old = state.columns.value[0];
    expect(old.dataIndex).toBe('reference.code.productSize.ext_12');
    expect(old.companyDisplay(testRows.value[0])).toBe('当前档案14');
    user.operations.delete('product:sizeGroup:query');
    expect(state.columns.value).toEqual([]);
    expect(old.headerValue(testRows.value[0])).toBe('');
    await settle();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(JSON.parse(JSON.stringify(testRows.value[0]))).toEqual({
      sizeId: '14', code: '历史尺码', rowExtensions: { ext_12: ['单据旧值'] },
    });
  });
  it('带入按真实主键匹配，同名手填行仍空，档案值不混进业务数据', async () => {
    testRows.value.push({ code: 'M14' }, { sizeId: '14' });
    const original = JSON.stringify(testRows.value);
    const state = size();
    expect(state.loading.value).toBe(true);
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/productSize/references', { ids: '14', view: 'list' });
    expect(state.loading.value).toBe(false);
    const [column] = state.columns.value;
    expect(column.title).toBe('尺码·测试');
    expect(testRows.value.map(column.companyDisplay)).toEqual(['正码14', '—', '正码14']);
    expect(column.headerValue(testRows.value[1])).toBe('');
    expect(JSON.stringify(testRows.value)).toBe(original);
    testRows.value[0].code = '改名';
    await settle();
    expect(api.get).toHaveBeenCalledTimes(1);
  });
  it('没有关联键也取授权列头，无效和越界键不会被发送', async () => {
    testRows.value = [{}, { sizeId: '0' }, { sizeId: '0014' }, { sizeId: '9223372036854775808' }, { sizeId: '14,16' }];
    const state = size();
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/productSize/references', { view: 'list' });
    expect(state.columns.value[0].companyDisplay({ sizeId: '14' })).toBe('—');
  });
  it('多人引用显示值按服务端字符串原样返回，不拆分分隔符也不误用行内扩展数组', async () => {
    const row = { sizeId: '14', rowExtensions: { ext_12: ['行内旧值甲', '行内旧值乙'] } };
    testRows.value = [row];
    api.get.mockResolvedValueOnce({
      data: {
        columns: [{ code: 'ext_12', label: '参与人' }],
        rows: [{ id: '14', values: { ext_12: '张三、李四\n王五,赵六' } }],
      },
    });
    const state = size();
    await settle();
    const column = state.columns.value[0]!;
    expect(column.headerValue(row)).toBe('张三、李四\n王五,赵六');
    expect(column.companyDisplay(row)).toBe('张三、李四\n王五,赵六');
    expect(row.rowExtensions).toEqual({ ext_12: ['行内旧值甲', '行内旧值乙'] });

    api.get.mockResolvedValueOnce({
      data: { columns: [{ code: 'ext_12', label: '参与人' }], rows: [{ id: '14', values: { ext_12: ['非字符串不透传'] } }] },
    });
    await state.reload();
    await settle();
    const next = state.columns.value[0]!;
    expect(next.headerValue(row)).toBe('');
    expect(next.companyDisplay(row)).toBe('—');
  });
  it('合并并发同源请求，每批不超过 100，分开列表和详情，跨控件不泄漏其他行', async () => {
    const ids = Array.from({ length: 205 }, (_, i) => String(BigInt('9007199254740999') + BigInt(i)));
    testRows.value = ids.map(sizeId => ({ sizeId }));
    const first = size();
    const second = size('other');
    const detail = size('other', 'detail');
    await settle();
    await settle();
    expect(api.get).toHaveBeenCalledTimes(6);
    const calls = api.get.mock.calls.map(([, query]) => query);
    for (const view of ['list', 'detail']) {
      const groups = calls.filter(q => q.view === view).map(q => q.ids.split(','));
      expect(groups.map(group => group.length)).toEqual([100, 100, 5]);
      expect(groups.flat()).toEqual(ids);
    }
    expect(first.columns.value[0].key).not.toBe(second.columns.value[0].key);
    expect(detail.columns.value[0].companyDisplay(testRows.value[204])).toBe('正码' + ids[204]);
    expect(first.columns.value[0].companyDisplay({ sizeId: '1' })).toBe('—');
  });
  it('无权、停用、报表备注、未知来源、无动态字段均不发请求', async () => {
    user.operations.clear();
    const state = size();
    await settle();
    user.operations.add('product:sizeGroup:query');
    enabled.value = false;
    await settle();
    enabled.value = true;
    user.dynamicResources.clear();
    await settle();
    for (const name of ['__proto__', '../bad', 'stockFinishedNote', 'productBarcode']) {
      source.value = name;
      user.dynamicResources.add(name);
      await settle();
    }
    expect(state.columns.value).toEqual([]);
    expect(api.get).not.toHaveBeenCalled();
  });
  it('即使服务返回额外字段或额外数据，也再次按源和当前引用收窄', async () => {
    const response = answer('14,15');
    response.data.columns.push({ code: 'ext_13', label: '保密' });
    api.get.mockResolvedValueOnce(response);
    const state = size();
    await settle();
    expect(state.columns.value.map(c => c.title)).toEqual(['尺码·测试']);
    const [column] = state.columns.value;
    expect(column.companyDisplay({ sizeId: '15' })).toBe('—');
    testRows.value = [{ sizeId: '15' }];
    expect(column.companyDisplay({ sizeId: '14' })).toBe('—');
    await settle();
    expect(state.columns.value[0].companyDisplay(testRows.value[0])).toBe('正码15');
    user.fieldPermissionMap.delete('productSize:ext_12');
    expect(state.columns.value).toEqual([]);
    expect(column.companyDisplay({ sizeId: '14' })).toBe('—');
  });
  it('权限换代同步清除标题和旧回调，换代前慢请求不能覆盖新结果', async () => {
    const state = size();
    await settle();
    const old = state.columns.value[0];
    let resolve!: (data: ReturnType<typeof answer>) => void;
    api.get.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const pending = state.reload();
    await nextTick();
    user.permissionVersion = 'b';
    expect(state.columns.value).toEqual([]);
    expect(old.companyDisplay(testRows.value[0])).toBe('—');
    api.get.mockResolvedValueOnce(answer('14', '新名称'));
    await settle();
    resolve(answer('14', '已撤回'));
    await pending;
    expect(state.columns.value[0].title).toBe('尺码·新名称');
    user.permissionsReady = false;
    expect(state.columns.value).toEqual([]);
  });
  it('同键重新读回原单后更新显示文本，保留列宽，旧会话的取值回调立即失效', async () => {
    const state = size();
    await settle();
    const before = state.columns.value[0];
    api.get.mockResolvedValueOnce(answer('14', '测试', '新值'));
    testRows.value = [{ sizeId: '14' }];
    await nextTick();
    expect(before.companyDisplay(testRows.value[0])).toBe('—');
    expect(state.columns.value[0].companyDisplay(testRows.value[0])).toBe('—');
    await settle();
    const after = state.columns.value[0];
    expect(after.key).toBe(before.key);
    expect(after.companyDisplay(testRows.value[0])).toBe('新值14');
    api.session++;
    expect(after.companyDisplay(testRows.value[0])).toBe('—');
  });
  it('来源重新发布后重新裁剪，加载失败不沿用旧值，支持重试', async () => {
    const state = size();
    await settle();
    api.get.mockRejectedValueOnce(new Error('offline'));
    published.value.productSize = 7;
    expect(state.columns.value).toEqual([]);
    await settle();
    expect(state.failed.value).toBe(true);
    expect(state.columns.value).toEqual([]);
    await state.reload();
    expect(state.failed.value).toBe(false);
    expect(state.columns.value).toHaveLength(1);
  });
  it('分批返回不同版本会丢弃整组，未发出即失效的操作可以结束等待', async () => {
    testRows.value = Array.from({ length: 101 }, (_, i) => ({ sizeId: String(i + 1) }));
    api.get.mockResolvedValueOnce(answer('1', '过期'));
    const state = size();
    await settle();
    expect(state.columns.value).toEqual([]);
    expect(state.failed.value).toBe(true);
    const discarded = state.reload();
    enabled.value = false;
    await discarded;
    expect(api.get).toHaveBeenCalledTimes(2);
  });
  it('同轮共享列名和文本，只有完整本地列表可按原档声明筛选，禁止子行或隐藏列', async () => {
    const fields = Array.from({ length: 6 }, (_, index) => ({
      field: { code: 'ext_' + (index + 12), anchor: index === 2 ? 'rows.lines' : 'record',
        active: index !== 3, searchable: index === 4 ? 'false' : true, inList: index !== 5 },
    }));
    const columns = fields.map(({ field }) => ({ code: field.code, label: field.code, searchable: true }));
    for (const { code } of columns) user.fieldPermissionMap.set('productSize:' + code, true);
    api.get.mockImplementation(async (path: string) => path.endsWith('/references')
      ? { data: { ...answer().data, columns } }
      : { data: { revision: 2, fields, appearance: { hidden: ['ext_13'] } } });
    const paged = size(), local = size('all', 'list', true), sharing = size('mirror', 'list', true);
    const detail = size('record', 'detail', true);
    await settle();
    await settle();
    expect(api.get).toHaveBeenCalledTimes(3);
    expect(api.get.mock.calls.filter(([url]) => url.endsWith('/extensions'))).toHaveLength(1);
    for (const ref of [local, sharing]) expect(ref.columns.value.filter(c => c.localFilter).map(c => c.fieldCode)).toEqual(['ext_12']);
    for (const ref of [paged, detail]) {
      expect(ref.columns.value[0].headerValue(testRows.value[0])).toBe('正码14');
      expect(ref.columns.value.some(c => c.localFilter)).toBe(false);
    }
  });
  it('筛选定义回读失败或版本落后时不接受批读夹带的筛选标识', async () => {
    const response = answer();
    Object.assign(response.data.columns[0], { searchable: true });
    published.value.productSize = 4;
    api.get.mockResolvedValueOnce(response).mockRejectedValueOnce(new Error('failed'));
    const state = size('all', 'list', true);
    await settle();
    await settle();
    expect(state.columns.value[0].localFilter).toBe(false);
    api.get.mockResolvedValueOnce(response).mockResolvedValueOnce({ data: { revision: 3, fields: [
      { field: { code: 'ext_12', anchor: 'record', active: true, inList: true, searchable: true } },
    ] } });
    await state.reload();
    expect(state.columns.value[0].localFilter).toBe(false);
    expect(state.columns.value[0].companyDisplay(testRows.value[0])).toBe('正码14');
  });
  it('连续切换 A、B、A 时，两次迟到响应都不能替换最后一次的值', async () => {
    const late: ((value: ReturnType<typeof answer>) => void)[] = [];
    const defer = () => new Promise(done => late.push(done));
    api.get.mockImplementationOnce(defer).mockImplementationOnce(defer).mockResolvedValueOnce(answer('14', '最新'));
    const state = size();
    await settle();
    testRows.value = [{ sizeId: '15' }];
    await settle();
    testRows.value = [{ sizeId: '14' }];
    await settle();
    expect(api.get.mock.calls.map(([, query]) => query.ids)).toEqual(['14', '15', '14']);
    late[1](answer('15', '旧乙'));
    late[0](answer('14', '旧甲'));
    await settle();
    expect(state.columns.value[0].title).toBe('尺码·最新');
    expect(state.columns.value[0].companyDisplay({ sizeId: '15' })).toBe('—');
  });
  it('投影控件只按响应身份重读，临时代理对象重建不会反复发送', async () => {
    const page = ref({ id: '14' }), renderCount = ref(0);
    const state = scope.run(() => useReferenceFields<Size>({
      source: 'productSize', slot: 'candidate', label: '尺码', enabled: () => true, id: row => row.sizeId,
      rows: () => [reactive({ sizeId: page.value.id, code: String(renderCount.value) })], refreshKey: () => page.value,
    }))!;
    await settle();
    for (let i = 0; i < 4; i++) { renderCount.value++; await settle(); }
    expect(api.get).toHaveBeenCalledTimes(1);
    api.get.mockResolvedValueOnce(answer('14', '回读'));
    page.value = { id: '14' };
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(state.columns.value[0].title).toBe('尺码·回读');
  });
  it.each(['productBarcode', 'productPrice', 'materialPlan', 'supplyInventory'] as const)(
    '%s 详情以选行键读取文本，撤销关联字段后不显示旧值或读取编辑目录', async (module) => {
      const owner = modules[module].source;
      user.dynamicResources = new Set([owner]);
      const key = module === 'materialPlan' ? 'materialPlan:orderNo'
        : module === 'supplyInventory' ? 'supplyInbound:materialId' : module + ':itemId';
      user.fieldPermissionMap = new Map([key, owner + ':ext_12', 'productItem:skus', 'productItem:code',
        'productionOrder:orderNo', 'productionOrder:status', 'basicWarehouse:code', 'basicWarehouse:name',
        'supplyInbound:warehouseId'].map(field => [field, true]));
      user.operations = new Set([modules[module].permission + ':query', modules[owner].permission + ':query',
        'supply:inbound:inventory', 'basic:warehouse:query']);
      const root = node('div');
      const app = renderer.createApp(SourceFields, { module, id: '9007199254740993' });
      app.component('ASpin', { render: () => null });
      app.component('AButton', { render: () => null });
      app.mount(root);
      try {
        await settle();
        if (module === 'productBarcode' || module === 'productPrice') {
          expect(api.get).not.toHaveBeenCalled();
          expect(content(root)).toBe('');
          user.operations.add('product:item:queryFormalItem');
          await settle();
        }
        expect(api.get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/' + module + '/references',
          { ids: '9007199254740993', view: 'detail' });
        expect(content(root)).toContain(modules[owner].title + '·测试');
        expect(content(root)).toContain('正码9007199254740993');
        user.fieldPermissionMap.delete(key);
        await settle();
        expect(content(root)).toBe('');
        expect(api.get).toHaveBeenCalledTimes(1);
      } finally { app.unmount(); }
    }
  );
  it('单条展示区响应选中 ID 与会话变更，不缓存旧值', async () => {
    const root = node('div');
    const app = renderer.createApp(ReferenceValues, { source: 'productSize', label: '尺码', id: '14', enabled: true });
    app.config.warnHandler = () => undefined;
    app.mount(root);
    try {
      await settle();
      expect(content(root)).toContain('尺码·测试');
      expect(content(root)).toContain('正码14');
      expect(api.get.mock.calls[0][1]).toEqual({ ids: '14', view: 'detail' });
      user.permissionsReady = false;
      await settle();
      expect(content(root)).toBe('');
    } finally { app.unmount(); }
  });
});
