import { modules, type Module } from '/@/components/business/design/modules';
import type { useUserStore } from '/@/store/modules/system/user';
import type { CatalogRow } from '../product/catalog';
import type { DeliveryField } from './fields';
import { canSelectArchive } from './linked-archive';

type Permissions = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canViewField'>;

export function deliverySource(field: DeliveryField): Module | undefined {
  if (field.linkedId === 'voucherSubjectId') return 'supplySubject';
  if (field.linkedId === 'covenantId') return 'basicCovenant';
  switch (field.source) {
    case 'freightSupplier':
    case 'deliverySupplier':
      return 'partnerSupplier';
    case 'basicCurrency':
    case 'basicCountry':
    case 'basicTransport':
    case 'basicDeliveryCategory':
    case 'basicTrade':
      return field.source;
  }
}

export function canReadDeliverySource(user: Permissions, field: DeliveryField) {
  const source = deliverySource(field);
  if (!source || !user.hasPermission(modules[source].permission + ':query')) return false;
  if (field.linkedId) return canSelectArchive(user, field.linkedId);
  if (source === 'basicCurrency' && !user.canViewField(source, 'code')) return false;
  if (source === 'basicTrade' && !user.canViewField(source, 'tradeKind')) return false;
  return user.canViewField(source, 'name');
}

// 同一表单兼有文本和关联模式。解除关联后保留原文字，但不能再按文字查找或展示原来源。
export function deliveryId(field: DeliveryField, row: Partial<CatalogRow>) {
  if (!deliverySource(field)) return;
  const value = row[field.linkedId ?? field.key];
  return typeof value === 'string' && value && value !== '0' ? value : undefined;
}
