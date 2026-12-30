import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive, ref } from 'vue';
import { settle } from '/@/test-utils/renderer';
import { configs, type Kind, type Line, type Option } from '/@/api/business/cooperation/cooperation-api';
import type { OutsideEvent, OutsideRow } from '/@/api/business/cooperation/outside-api';
import { modules } from '/@/components/business/design/modules';
import { bindings, outsideLots, referenceText, useCooperationFields } from '../references';
import { useEventFields, useOutsideFields } from '../outside-references';
import { fromSource, sizeMatrix } from '../components/detail-lines';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ generation: 1 }), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const denied = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true,
  dynamicResources: new Set(Object.values(modules).map(module => module.source)),
  permissionVersion: '1',
  fieldPermissionMap: new Map(),
  hasPermission: (op: string) => !denied.has(op),
  canViewField: (module: string, key: string) => !denied.has(module + '.' + key),
});
let scope = effectScope();
const allowed = () => true;
const path = (source: string) => '/admin/pageFields/' + source + '/references';
beforeEach(() => {
  scope = effectScope();
  denied.clear();
  api.get.mockReset().mockImplementation(async (_url: string, params: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_9', label: '产地' }],
      rows: params.ids?.split(',').map(id => ({ id, values: { ext_9: '资料' + id } })) ?? [],
    },
  }));
});
afterEach(() => scope.stop());

describe('外协关联资料', () => {
  it('逐项核对十六种业务及其来源，明细键、名称与手工色码不能作为档案主键', () => {
    const kinds = Object.keys(configs) as Kind[];
    expect(kinds).toHaveLength(16);
    for (const kind of kinds) {
      const config = configs[kind];
      expect(bindings(kind, 'sourceId').map(item => item.source)).toEqual(config.sources.map(source => configs[source].resource));
      for (const field of ['employeeId', 'sourceLineId', 'sourceBomId', 'productionLineId', 'color', 'size', 'spec']) {
        expect(bindings(kind, field)).toEqual([]);
      }
      for (const field of [...config.headers, ...config.columns].filter(key => key.endsWith('Id'))) {
        if (!['employeeId', 'sourceLineId', 'sourceBomId', 'productionLineId'].includes(field)) expect(bindings(kind, field).length).toBeGreaterThan(0);
      }
    }
  });

  it('按当前候选的实际来源分组，选择后保留原文，不引入只读值', async () => {
    const choices: Option[] = [
      { value: '15', label: '领料历史名', sourceKind: 'fabricpick' },
      { value: '25', label: '辅料名', sourceKind: 'accessoryissue' },
      { value: '35', label: '错单种', sourceKind: 'process' },
    ];
    const original = JSON.stringify(choices);
    const open = ref(true);
    const fields = scope.run(() => useCooperationFields({
      kind: 'refund', fields: ['sourceId'], rows: () => choices, option: true, view: 'list', visible: () => open.value,
    }))!;
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledWith(path('cooperationFabricpick'), { ids: '15', view: 'list' });
    expect(api.get).toHaveBeenCalledWith(path('cooperationAccessoryissue'), { ids: '25', view: 'list' });
    expect(referenceText(fields.value, choices[0])).toContain('资料15');
    expect(referenceText(fields.value, choices[2])).toBe('');
    expect(JSON.stringify(choices)).toBe(original);
    open.value = false;
    expect(fields.value).toEqual([]);
  });

  it('同款不同规格逐码显示，转单行沿用原始快照；失去款色查看权后规格同步失效', async () => {
    const rows: Line[] = ['S', 'L'].map((size, index) => ({
      id: String(index + 71), lineType: 'OUTPUT', sourceLineId: String(index + 81), styleId: '9007199254740995',
      styleName: '历史款号', size, color: '红', skuId: String(index + 21), skuName: '历史规格' + size,
    }));
    const matrix = sizeMatrix(rows, row => row.id!);
    const fields = scope.run(() => useCooperationFields({
      kind: 'processin', fields: ['styleId', 'skuId', 'sourceLineId', 'color', 'size'], rows: () => matrix.included, visible: allowed,
    }))!;
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenCalledWith(path('productItem'), { ids: '9007199254740995', view: 'detail' });
    expect(api.get).toHaveBeenCalledWith(path('productBarcode'), { ids: '21,22', view: 'detail' });
    expect(fields.value.every(column => column.headerQuery === 'resize')).toBe(true);
    expect(referenceText(fields.value, matrix.groups[0].bySize.get('S')!)).toContain('资料21');
    expect(referenceText(fields.value, matrix.groups[0].bySize.get('L')!)).toContain('资料22');
    const source = { ...rows[0], value: '81', label: '转单行', take: '1' };
    const saved = fromSource(source, 'sourceLineId', allowed, allowed);
    expect(saved).toMatchObject({ styleName: '历史款号', skuName: '历史规格S', skuId: '21', sourceLineId: '81' });
    expect(JSON.stringify(saved)).not.toMatch(/资料|reference|ext_9/);
    denied.add('productItem.colors');
    await settle();
    expect(fields.value.map(column => column.title)).toEqual(['款号·产地']);
    denied.add('cooperationProcessin.styleId');
    expect(fields.value).toEqual([]);
  });

  it('调整申请经原单行定位，档案类型、授权和来源缺失分别过滤', async () => {
    const originals = new Map<string, Line>([
      ['8', { materialId: '31', accessoryFlag: false }],
      ['9', { materialId: '32', accessoryFlag: true }],
    ]);
    const lines = [{ lineId: '8' }, { lineId: '9' }, { lineId: '10' }];
    const fields = scope.run(() => useCooperationFields({
      kind: 'material', fields: ['materialId'], rows: () => lines, subject: row => originals.get(row.lineId), visible: allowed,
    }))!;
    await settle();
    expect(api.get).toHaveBeenCalledWith(path('materialItem'), { ids: '31', view: 'detail' });
    expect(api.get).toHaveBeenCalledWith(path('materialAccessory'), { ids: '32', view: 'detail' });
    expect(referenceText(fields.value, lines[2])).toBe('');
    denied.add('material:accessory:query');
    expect(referenceText(fields.value, lines[1])).toBe('');
    expect(referenceText(fields.value, lines[0])).toContain('资料31');
  });

  it('在外台账混查按真实领料单和加工单分流，单一来源不重复展示原有领料扩展列', async () => {
    const rows: OutsideRow[] = [
      { id: '9', kind: 'fabricpick', documentId: '11', number: '领料1', sourceNumber: '工单1', sourceId: '21', materialName: '面料', materialId: '31' },
      { id: '10', kind: 'accessoryissue', documentId: '12', number: '领料2', sourceNumber: '工单2', sourceId: '22', materialName: '辅料', materialId: '32' },
      { id: '13', kind: 'fabricissue', sourceNumber: '只有历史文字', batch: '仅批号' },
    ];
    const mixed = ref(true);
    const fields = scope.run(() => useOutsideFields(() => rows, allowed, 'list', () => mixed.value))!;
    await settle();
    for (const [source, ids] of [['cooperationFabricpick', '11'], ['cooperationAccessoryissue', '12'], ['cooperationProcess', '21'],
      ['cooperationMaterial', '22'], ['materialItem', '31'], ['materialAccessory', '32']]) {
      expect(api.get).toHaveBeenCalledWith(path(source), { ids, view: 'list' });
    }
    expect(api.get).toHaveBeenCalledTimes(6);
    expect(referenceText(fields.value, rows[2])).toBe('');
    mixed.value = false;
    expect(referenceText(fields.value, rows[0])).not.toContain('资料11');
    expect(referenceText(fields.value, rows[0])).toContain('资料21');
    denied.add('cooperationProcess.factoryId');
    expect(referenceText(fields.value, rows[0])).toBe('');
  });

  it('退料与核销按原领料行保留批次关联，复制和重新排序不串行，也不写入草稿', () => {
    const lots = outsideLots();
    const row: Line = { sourceLineId: '81', stockName: '原批号' };
    const snapshot = JSON.stringify(row);
    lots.bind(row, '81', '307');
    expect(lots.id(reactive(row))).toBe('307');
    expect(JSON.stringify(row)).toBe(snapshot);
    const copy = { ...row };
    expect(lots.id(copy)).toBeUndefined();
    lots.bind(copy, '81', lots.id(row));
    const reordered = reactive([copy, row]).reverse();
    reordered[0].sourceLineId = '93';
    expect(lots.id(reordered[0])).toBeUndefined();
    expect(lots.id(reordered[1])).toBe('307');
    expect(lots.id({ ...copy, stockId: '308' })).toBe('308');
  });

  it('流水只认真实关联单键，失去动作授权后立即隐藏', async () => {
    const rows: OutsideEvent[] = [
      { id: '55', documentId: '31', documentKind: 'refund', actionName: '退料过账', number: 'RF31' },
      { id: '56', actionName: '领料冲销', number: '单号不能反查' },
    ];
    const action = ref(true);
    const fields = scope.run(() => useEventFields(() => rows, key => key !== 'actionName' || action.value))!;
    await settle();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(path('cooperationRefund'), { ids: '31', view: 'detail' });
    expect(referenceText(fields.value, rows[1])).toBe('');
    action.value = false;
    expect(fields.value).toEqual([]);
  });
});
