import { computed } from 'vue';
import type { SampleRecord } from '/@/api/business/mps/sample/sample-model';
import { labelKey } from '/@/constants/business/mps/sample/sample-const';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import { validId } from './access';

// 样衣单的制单行、成品批次、货品规格都不是制单或款号主键。只接受接口独立授权的键和名称。
type Owner = Partial<SampleRecord>;
type View = (key: string) => boolean;
const links = {
  loan: { anchor: 'sourceId', source: 'mpsSample', label: '原借出单' },
  returning: { anchor: 'number', source: 'mpsSample', label: '原借出单' },
  style: { anchor: 'styleId', source: 'productItem', label: '款号' },
  warehouse: { anchor: 'warehouseId', source: 'basicWarehouse', label: '仓库' },
  bin: { anchor: 'binId', source: 'basicLocation', label: '库位' },
  outbound: { anchor: 'stockId', source: 'stockOtherout', label: '其他出库单' },
  inbound: { anchor: 'stockId', source: 'stockOtherin', label: '其他入库单' },
} as const;
type Link = keyof typeof links;
const columns = {
  list: ['loan', 'style', 'warehouse', 'bin', 'outbound', 'inbound'],
  batch: ['style', 'bin'],
  returns: ['returning', 'style'],
} as const satisfies Record<string, readonly Link[]>;

function labeled(id?: string, name?: string) {
  const label = name?.trim();
  return validId(id) && label && label !== '—' && label !== id ? id : undefined;
}

export function sampleReference(key: Link, row: Owner) {
  switch (key) {
    case 'returning': return row.kind === 'LOAN' ? labeled(row.id, row.number) : undefined;
    case 'loan': return row.kind === 'RETURN' && validId(row.id) && row.id !== row.sourceId ? labeled(row.sourceId, row.sourceName) : undefined;
    case 'style': return labeled(row.styleId, row.styleName);
    case 'warehouse': return labeled(row.warehouseId, row.warehouseName);
    case 'bin': return labeled(row.binId, row.binName);
    case 'outbound': return row.kind === 'LOAN' ? labeled(row.stockId, row.stockName) : undefined;
    case 'inbound': return row.kind === 'RETURN' ? labeled(row.stockId, row.stockName) : undefined;
  }
}

function useLinkAccess(view: View) {
  const user = useUserStore();
  return (key: Link) => {
    const { anchor, source } = links[key];
    if (!view(anchor)) return false;
    switch (key) {
      case 'loan':
      case 'returning': return view('kind') && view('sourceId') && view('number');
      case 'outbound':
      case 'inbound': return view('kind') && user.canViewField(source, 'number');
      case 'warehouse':
      case 'style':
      case 'bin': return user.canViewField(source, 'name') && user.canViewField(source, 'code');
    }
  };
}

/** 列的显示和提交状态相互独立，个人隐藏原列后立即撤回对应的引用列。 */
export function useSampleColumns<Row extends Owner>(
  scope: keyof typeof columns, rows: () => readonly Row[], view: View, visible: View
) {
  const allowed = useLinkAccess(view);
  const states = columns[scope].map(key => {
    const { source, anchor, label } = links[key];
    return useReferenceFields<Row>({
      source, label, slot: key, rows,
      view: scope === 'returns' ? 'detail' : 'list',
      completeRows: scope === 'returns',
      enabled: () => visible(labelKey(anchor)) && allowed(key),
      id: row => sampleReference(key, row),
    });
  });
  return computed(() => states.flatMap(state => state.columns.value));
}

/** 详情只读资料跟随原字段。展示组件独立读取，不向草稿、保存体或归还行写值。 */
export function useSampleDetails(view: View) {
  const allowed = useLinkAccess(view);
  return (anchor: string, row?: Owner) => {
    if (!row) return [];
    return columns.list.flatMap(key => {
      const link = links[key];
      if (link.anchor !== anchor || !allowed(key)) return [];
      const id = sampleReference(key, row);
      return id ? [{ id, source: link.source, label: link.label, enabled: true }] : [];
    });
  };
}
