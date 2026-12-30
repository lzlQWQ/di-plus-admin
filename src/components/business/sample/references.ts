import type { Kind, Line } from '/@/api/business/sample/sample-api';
import type { Module } from '/@/components/business/design/modules';
import type { Reference } from '/@/components/business/workforce/references';
import { useUserStore } from '/@/store/modules/system/user';

// 样衣员工取登录账号，节点取字典，颜色、尺码和工序是文字快照，不能按名称或同号关联人事/节点/尺码档案。
const headers = [
  ['styleId', 'productItem', '款号'],
  ['customerId', 'customer', '客户'],
  ['factoryId', 'partnerFactory', '加工厂'],
  ['sourceId', 'sampleOrder', '样品订单'],
  ['repairReviewId', 'sampleReview', '返修评审'],
] as const;

export const sampleModule = (kind: Kind) => ('sample' + kind[0].toUpperCase() + kind.slice(1)) as Module;
export const sampleSource = (key: string) => headers.find(([field]) => field === key)?.[1];
export const documentLinks = <Row extends Line>(visible: (key: string) => boolean): Reference<Row>[] =>
  headers.map(([field, source, label]) => ({ source, slot: field, label, id: (row) => row[field], enabled: () => visible(field) }));

/** 两类物料共表。接口未提供类别时按同一真实主键分别交给两套范围核验，不从编码前缀推断类别。 */
export function materialLinks<Row>(
  key: (row: Row) => unknown,
  enabled: () => boolean,
  accessory?: (row: Row) => boolean | undefined
): Reference<Row>[] {
  const user = useUserStore();
  return ([false, true] as const).map((isAccessory) => {
    const source = isAccessory ? 'materialAccessory' : 'materialItem';
    return {
      source,
      slot: isAccessory ? 'accessory' : 'fabric',
      label: isAccessory ? '辅料' : '面料',
      id: (row) => {
        const type = accessory?.(row);
        return type == null || type === isAccessory ? key(row) : undefined;
      },
      enabled: () => enabled() && user.hasPermission(isAccessory ? 'material:accessory:query' : 'material:item:query') &&
        ['code', 'name'].every((field) => user.canViewField(source, field)),
    };
  });
}
