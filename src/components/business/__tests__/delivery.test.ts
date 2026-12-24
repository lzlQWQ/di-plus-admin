import { describe, expect, it } from 'vitest';
import { deliveryArchives, type DeliveryResource } from '../delivery/fields';
import { useArchiveTabs } from '../archive-tabs';

describe('配送档案权限与分区', () => {
  it.each(Object.keys(deliveryArchives) as DeliveryResource[])('%s 每个授权字段都有可达页签', (resource) => {
    const { fields } = deliveryArchives[resource];
    expect(new Set(fields.map((f) => f.key)).size).toEqual(fields.length);
    for (const field of fields) {
      const { tabs } = useArchiveTabs(resource, (key) => key === field.key);
      expect(tabs.value).toEqual([field.group]);
    }
  });
  it('没有银行字段权限时不展示空的收款账户页', () => {
    const { tabs } = useArchiveTabs('partnerSupplierAddress', (key) => ['supplierId', 'name', 'payType'].includes(key));
    expect(tabs.value).toEqual(['联系地址', '交付与结算']);
  });
});
