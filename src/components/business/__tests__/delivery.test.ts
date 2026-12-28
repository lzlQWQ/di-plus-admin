import { describe, expect, it } from 'vitest';
import { covenantTypes, deliveryArchives, type DeliveryResource } from '../delivery/fields';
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

describe('单据前置档案', () => {
  it.each([
    ['basicCovenant', ['name', 'covenantType', 'covenant']],
    ['basicBankAccount', ['name', 'bankName', 'bankAccount']],
    ['productStandard', ['name', 'standard', 'safe']],
  ] as const)('%s 表单与导入使用同一份必填授权清单', (resource, keys) => {
    expect(deliveryArchives[resource].fields.filter((field) => 'required' in field && field.required).map((field) => field.key)).toEqual(keys);
  });

  it('条款正文和译文分别显示，隐藏字段不会激活无权访问的页签', () => {
    const { tab, tabs, revealField } = useArchiveTabs('basicCovenant', (key) => key === 'covenant' || key === 'covenantEn');
    expect(tabs.value).toEqual(['条款信息', '多语言']);
    expect(tab.value).toBe('条款信息');
    revealField('covenantTw');
    expect(tab.value).toBe('条款信息');
    revealField('covenantEn');
    expect(tab.value).toBe('多语言');
    expect(covenantTypes.map(({ value }) => value)).toEqual(['面料采购单', '辅料采购单', '预付款单', '外协加工单', '成品外购单', '物料加工单']);
  });
});
