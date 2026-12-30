import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, effectScope, h, ref } from 'vue';
import { all, content, node, renderer, settle } from '/@/test-utils/renderer';
import { useLinkedColumns, type Anchor } from '../reference-columns';
import { movementLinks } from '../movement/references';
import { pieceLinks, reportLinks, ticketLinks } from '../../pieces/stock/references';
import PieceSelect from '../../pieces/stock/piece-select.vue';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import type { PieceVO } from '/@/api/business/pieces/stock/stock-model';
import type { Mode, MovementRow } from '/@/api/business/stock/movement/movement-model';

const get = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: get }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ generation: 1 }), isCurrentSession: () => true,
}));
vi.mock('/@/components/business/partner/reference', () => ({ canReference: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => user,
}));
const user = {
  permissionsReady: true, permissionVersion: '1', fieldPermissionMap: new Map(),
  dynamicResources: new Set([
    'basicWarehouse', 'basicLocation', 'partnerFactory', 'pieceStock', 'mpsOrder', 'cuttingPlan',
    'productItem', 'materialItem', 'materialAccessory', 'customer', 'supplyProgress',
  ]),
  hasPermission: () => true, canViewField: () => true,
};
let scope = effectScope();
beforeEach(() => {
  scope = effectScope();
  get.mockReset().mockImplementation(async (_path: string, query: { ids?: string }) => ({
    data: {
      columns: [{ code: 'ext_12', label: '标记' }],
      rows: (query.ids || '').split(',').filter(Boolean).map(id => ({ id, values: { ext_12: '源' + id } })),
    },
  }));
});
afterEach(() => scope.stop());
const anchors = (...keys: string[]) => keys.map(dataIndex => ({ dataIndex }));
const requests = (source: string) => get.mock.calls.filter(([path]) => path === '/admin/pageFields/' + source + '/references').map(([, query]) => query);
function values<Row>(columns: readonly object[], row: Row) {
  return columns.filter((c): c is ReferenceColumn<Row> => 'reference' in c)
    .map(c => [c.title, c.companyDisplay(row)]);
}

describe('库存单据只读引用', () => {
  it('仓库及调入仓同批分列，原入库和加工厂分别授权，公司隐藏或权限撤销立即消失', async () => {
    const row: PieceVO = { id: '1', version: 3, warehouseId: '2', targetWarehouseId: '3', sourceId: '4', factoryId: '5' };
    const original = { ...row };
    const columns = ref<Anchor[]>(anchors('warehouseId', 'targetWarehouseId', 'sourceId', 'factoryId'));
    const denied = ref('');
    const output = scope.run(() => useLinkedColumns(() => [row], () => columns.value, key => key !== denied.value, pieceLinks))!;
    await settle();
    expect(requests('basicWarehouse')).toEqual([{ ids: '2,3', view: 'list' }]);
    expect(values(output.value, row)).toEqual([
      ['仓库·标记', '源2'], ['调入仓·标记', '源3'], ['原入库单·标记', '源4'], ['委外加工厂·标记', '源5'],
    ]);
    columns.value[0].hidden = true;
    columns.value[1].showFlag = false;
    denied.value = 'factoryId';
    expect(values(output.value, row)).toEqual([['原入库单·标记', '源4']]);
    expect(row).toEqual(original);
  });

  it('工票只按裁剪计划及生产制单真键读取，撤掉制单字段不拿工票键替代', async () => {
    const rows: PieceVO[] = [{ id: '11', version: 1, ticketId: '12', planId: '13', mpsId: '14' },
      { id: '15', version: 1, ticketId: '16' }];
    const canReadOrder = ref(true);
    const output = scope.run(() => useLinkedColumns(() => rows, () => anchors('ticketNo'), () => true,
      ticketLinks<PieceVO>('ticketNo', row => row, () => canReadOrder.value), 'detail'))!;
    await settle();
    expect(requests('cuttingPlan')).toEqual([{ ids: '13', view: 'detail' }]);
    expect(requests('mpsOrder')).toEqual([{ ids: '14', view: 'detail' }]);
    expect(values(output.value, rows[1])).toEqual([['裁剪计划·标记', '—'], ['生产制单·标记', '—']]);
    canReadOrder.value = false;
    expect(values(output.value, rows[0])).toEqual([['裁剪计划·标记', '源13']]);
  });

  it('流水按 documentId 回查专账，齐套按子件款号真实主键读取，余额和无来源事件留空', async () => {
    const rows: PieceVO[] = [
      { id: '21', version: 1, number: '单号', documentId: '22' },
      { id: '23', version: 1, itemCode: '同名', itemId: '24' },
      { id: '25', version: 1, number: '单号', itemCode: '同名' },
    ];
    const output = scope.run(() => useLinkedColumns(() => rows, () => anchors('number', 'itemCode'), () => true, reportLinks))!;
    await settle();
    expect(requests('pieceStock')).toEqual([{ ids: '22', view: 'list' }]);
    expect(requests('productItem')).toEqual([{ ids: '24', view: 'list' }]);
    expect(values(output.value, rows[2])).toEqual([['专账单·标记', '—'], ['子件款号·标记', '—']]);
  });

  it('收发预览按面辅料身份隔离，来源明细键、汇总行键不冒充单头，分组切换及时收窄', async () => {
    const rows: MovementRow[] = [
      { id: '31', warehouseName: '成品', warehouseId: '32', materialName: '同名', materialId: '33', materialType: 'fabric' },
      { id: '32', materialName: '同名', materialId: '34', materialType: 'accessory', customerName: '客户', customerId: '35' },
      { id: 'g0', materialName: '同名', materialId: '36', sourceLineId: '37', lotId: '38', mpsLineId: '39' },
    ];
    const cols = anchors('warehouseName', 'materialName', 'customerName', 'sourceLineName', 'lotName', 'mpsLineName');
    const mode = ref<Mode>('detail');
    const links = movementLinks(() => mode.value, () => false, () => true);
    const output = scope.run(() => useLinkedColumns(() => rows, () => cols, () => true, links, 'detail'))!;
    await settle();
    expect(get).toHaveBeenCalledTimes(4);
    expect(requests('materialItem')).toEqual([{ ids: '33', view: 'detail' }]);
    expect(requests('materialAccessory')).toEqual([{ ids: '34', view: 'detail' }]);
    expect(values(output.value, rows[1])).toEqual([
      ['仓库·标记', '—'], ['面料·标记', '—'], ['辅料·标记', '源34'], ['客户·标记', '源35'],
    ]);
    mode.value = 'item';
    expect(values(output.value, rows[2])).toEqual([['仓库·标记', '—'], ['面料·标记', '—'], ['辅料·标记', '—']]);
    mode.value = 'document';
    await settle();
    expect(values(output.value, rows[1])).toEqual([['仓库·标记', '—'], ['客户·标记', '源35']]);
  });

  it('工票下拉仅打开后读取授权来源，保留原始标签与长主键，不能把票号当成计划号', async () => {
    const value = '90071992547409931';
    const options = [{ label: '票 A · 2 件', value, planId: '52', mpsId: '53' }];
    const onSelect = vi.fn();
    const app = renderer.createApp(PieceSelect, { options, enabled: true, orderVisible: false, onSelect });
    app.component('a-select', defineComponent({
      inheritAttrs: false,
      setup: (_, { attrs, slots }) => () => h('select', attrs, slots.option?.(options[0])),
    }));
    const root = node('root');
    app.mount(root);
    try {
      const picker = all(root).find(item => item.type === 'select')!;
      expect(get).not.toHaveBeenCalled();
      picker.props.onDropdownVisibleChange(true);
      await settle();
      expect(get).toHaveBeenCalledExactlyOnceWith('/admin/pageFields/cuttingPlan/references', { ids: '52', view: 'list' });
      expect(content(root)).toContain('裁剪计划·标记');
      expect(content(root)).toContain('源52');
      picker.props.onSelect(value);
      expect(onSelect).toHaveBeenCalledWith(value);
      expect(options).toEqual([{ label: '票 A · 2 件', value, planId: '52', mpsId: '53' }]);
    } finally {
      app.unmount();
    }
  });
});
