import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { Kind, Row } from '/@/api/business/project/project-model';

// ProjectService.labels 和 targets 同步裁剪关联外键与名称。面辅料是同一张表的不同授权范围，
// 分别交给来源接口校验原键所属类别，不能按名称、编码或在表中的位置推断。
const references = {
  style: { source: 'productItem', field: 'styleId', label: '款号' },
  fabric: { source: 'materialItem', field: 'materialId', label: '报价面料' },
  accessory: { source: 'materialAccessory', field: 'materialId', label: '报价辅料' },
  order: { source: 'sampleOrder', field: 'targetId', label: '关联样品订单' },
  quote: { source: 'sampleQuote', field: 'targetId', label: '关联报价' },
} as const;

export function useProjectReference(kind: Kind, name: keyof typeof references, rows: () => readonly Row[], shown: () => boolean) {
  const user = useUserStore();
  const resource = kind === 'design' ? 'designTask' : 'bidProject';
  const { source, field, label } = references[name];
  const required = field === 'targetId' ? ['number', 'status'] : ['code', 'name'];
  return useReferenceFields<Row>({
    source,
    label,
    slot: field,
    view: 'detail',
    rows,
    id: (row) => row[field],
    enabled: () =>
      shown() &&
      user.hasPermission('project:' + kind + ':query') &&
      user.canViewField(resource, 'lines') &&
      user.canViewField(resource, field) &&
      required.every((key) => user.canViewField(source, key)),
  }).columns;
}
