import { computed } from 'vue';
import { canView, configs, pickSources } from '/@/api/business/cooperation/cooperation-api';
import type { OutsideEvent, OutsideRow, PickKind, TransferKind } from '/@/api/business/cooperation/outside-api';
import { useProjection } from './references';

type Visible = (key: string) => boolean;

export function canReadPick(kind: PickKind) {
  const parent = configs[kind].sources[0];
  return !!parent &&
    ['status', 'lines', 'quantity', 'sourceId', 'sourceLineId', 'warehouseId', 'materialId'].every(key => canView(kind, key)) &&
    ['number', 'status', 'lines', 'lineType', 'quantity', 'materialId', 'factoryId'].every(key => canView(parent, key));
}

export function useOutsideFields(
  rows: () => readonly OutsideRow[], visible: Visible, view: 'list' | 'detail', includeDocuments: () => boolean
) {
  const allowed = computed(() => new Set(pickSources.filter(canReadPick)));
  const projection = (
    source: string, label: string, field: keyof OutsideRow,
    id: (row: OutsideRow, kind: PickKind) => string | undefined
  ) => useProjection<OutsideRow>({
    source, label, slot: 'outside_' + field + '_' + source, view, rows,
    enabled: () => visible('kind') && visible(field),
    id: row => row.kind && row[field] && allowed.value.has(row.kind) ? id(row, row.kind) : undefined,
  });
  const groups = [
    projection('partnerFactory', '加工厂', 'factoryName', row => row.factoryId),
    projection('basicWarehouse', '发料仓', 'warehouseName', row => row.warehouseId),
    projection('supplyInventory', '采购入库批次', 'batch', (row, kind) =>
      visible('warehouseName') && visible('materialName') && canView(kind, 'stockId') ? row.inboundId : undefined),
    ...(['fabric', 'accessory'] as const).map(type => projection(
      type === 'fabric' ? 'materialItem' : 'materialAccessory', type === 'fabric' ? '面料' : '辅料', 'materialName',
      (row, kind) => configs[kind].materialType === type ? row.materialId : undefined
    )),
    ...(['process', 'material'] as const).map(parent => projection(
      configs[parent].resource, configs[parent].title, 'sourceNumber',
      (row, kind) => configs[kind].sources.includes(parent) ? row.sourceId : undefined
    )),
    // 单一来源列表已有原生扩展列及其筛选，混合台账与只读详情再按真实领料单分开批读。
    ...pickSources.map(origin => projection(
      configs[origin].resource, configs[origin].title, 'number',
      (row, kind) => includeDocuments() && kind === origin && canView(kind, 'number') ? row.documentId : undefined
    )),
  ];
  return computed(() => groups.flatMap(group => group.value));
}

export function useEventFields(rows: () => readonly OutsideEvent[], visible: Visible) {
  const kinds: readonly (PickKind | TransferKind)[] = [...pickSources, 'refund', 'consume'];
  const groups = kinds.map(kind => useProjection<OutsideEvent>({
    source: configs[kind].resource, label: configs[kind].title, slot: 'movement_' + kind, rows,
    enabled: () => visible('kind') && visible('number') && visible('actionName') && canView(kind, 'number'),
    // 流水主键不参与原单检索，动作文案不能推断单据类型。
    id: row => row.documentKind === kind && row.number && row.actionName ? row.documentId : undefined,
  }));
  return computed(() => groups.flatMap(group => group.value));
}
