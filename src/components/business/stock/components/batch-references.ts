import { computed } from 'vue';
import { can, canView, configs, type Kind, type Option } from '/@/api/business/stock/stock-api';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';

type Picker = {
  kind: Kind;
  sourceLine?: boolean;
  active: () => boolean;
  shown: (key: string) => boolean;
  rows: () => readonly Option[];
};

// 批次、配货行和报工使用相同的候选结构，但只有报工的 value 是上游单头键。
export function useBatchReferences({ kind, sourceLine = false, active, rows, shown }: Picker) {
  const user = useUserStore();
  const visible = (field: string, row?: Option) => canView(kind, field, row, sourceLine);
  const goods = (type: 'fabric' | 'accessory') => {
    const fabric = type === 'fabric';
    const resource = fabric ? 'materialItem' : 'materialAccessory';
    return (!['transfer', 'count'].includes(kind) || can(kind, type)) &&
      user.hasPermission(fabric ? 'material:item:query' : 'material:accessory:query') &&
      user.canViewField(resource, 'code') && user.canViewField(resource, 'name');
  };
  function source(label: string, resource: string, field: string, fk: string, matches: (row: Option) => boolean) {
    const anchor = field === 'styleId' || field === 'materialId' ? 'product'
      : field === 'progressId' ? 'label' : field.replace(/Id$/, 'Name');
    // 逐行核对原字段和实际来源，只允许服务端给出的字符串主键。
    function id(row: Option) {
      const key = row[fk];
      return matches(row) && typeof key === 'string' && key && visible(field, row) ? key : undefined;
    }
    return useReferenceFields<Option>({
      label, source: resource, slot: field, rows, id,
      enabled: () => active() && shown(anchor) && visible(field) && rows().some(row => matches(row) && visible(field, row)),
    });
  }
  const refs = [
    source('款号', 'productItem', 'styleId', 'styleId', row => !!row.styleName && !row.materialId),
    source('面料', 'materialItem', 'materialId', 'materialId',
      row => !!row.materialName && !row.styleId && row.materialType === 'fabric' && goods('fabric')),
    source('辅料', 'materialAccessory', 'materialId', 'materialId',
      row => !!row.materialName && !row.styleId && row.materialType === 'accessory' && goods('accessory')),
    source('货位', 'basicLocation', 'binId', 'binId', row => configs[kind].derived.includes('binId') && !!row.binName),
    source('制单', 'mpsOrder', 'mpsLineId', 'mpsId', row => !!row.mpsLineId && !!row.mpsLineName),
  ];
  if (kind === 'selfin') refs.push(source('报工', 'supplyProgress', 'progressId', 'value', row => !!row.label));
  if (sourceLine && (kind === 'sale' || kind === 'salereturn')) {
    refs.push(source(kind === 'sale' ? '配货单' : '销售出库单', kind === 'sale' ? 'stockAllocate' : 'stockSale',
      'sourceLineId', 'sourceDocumentId', row => !!row.sourceLineName));
  }
  return {
    // 候选扩展只加载当前页，不允许以当前页的展示值在整批数据上筛选或排序。
    columns: computed(() => refs.flatMap(ref => ref.columns.value.map(column => ({ ...column, headerValue: undefined })))),
    failed: computed(() => refs.some(ref => ref.failed.value)),
    retry: () => Promise.all(refs.filter(ref => ref.failed.value).map(ref => ref.reload())),
  };
}
