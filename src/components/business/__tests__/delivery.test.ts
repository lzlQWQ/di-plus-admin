import { describe, expect, it } from 'vitest';
import { covenantTypes, deliveryArchives, type DeliveryResource } from '../delivery/fields';
import { useArchiveTabs } from '../archive-tabs';
import { canReadStandardMoney, canSelectArchive, currencySnapshots, visibleArchiveRows } from '../delivery/linked-archive';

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

describe('供应商地址的档案来源', () => {
  const source = {
    id: '901', version: 1, baseFlag: false, standardId: '902',
    standardName: 'CNY · 人民币', exchangeRate: '0.0000000110',
  };
  const allow = { exchangeRate: true, standardMoney: true };

  it('汇率和本位币先补空值，其余需要用户确认，不因尾零差异覆盖', () => {
    expect(currencySnapshots(source, { standardMoney: '旧币' }, allow)).toEqual({
      empty: { exchangeRate: '0.0000000110' }, occupied: { standardMoney: '人民币' }, labels: ['本位币'],
    });
    expect(currencySnapshots(source, { exchangeRate: '0.000000011' }, allow)).toEqual({
      empty: { standardMoney: '人民币' }, occupied: {}, labels: [],
    });
    expect(currencySnapshots({ ...source, name: '欧元', baseFlag: true }, { exchangeRate: '1' }, allow)).toEqual({
      empty: { standardMoney: '欧元' }, occupied: { exchangeRate: source.exchangeRate }, labels: ['汇率'],
    });
  });

  it('缺少来源字段或无目标写权时不补值、不覆盖已有值', () => {
    expect(currencySnapshots(source, { standardMoney: '历史' }, { exchangeRate: false, standardMoney: false }))
      .toEqual({ empty: {}, occupied: {}, labels: [] });
    expect(currencySnapshots({ ...source, standardId: null, exchangeRate: null }, { exchangeRate: '1' }, allow))
      .toEqual({ empty: {}, occupied: {}, labels: [] });
    const user = { hasPermission: () => true, canViewField: (_: string, key: string) => key === 'name' };
    expect(canReadStandardMoney(user)).toBe(false);
    expect(canSelectArchive(user, 'voucherSubjectId')).toBe(false);
    expect(canSelectArchive(user, 'covenantId')).toBe(false);
    const historical = { voucherSubjectName: '历史科目', covenantName: '手填合同' };
    const linked = { ...historical, voucherSubjectId: '91', covenantId: '92' };
    expect(visibleArchiveRows(user, [linked, { ...historical, voucherSubjectId: null, covenantId: null }])).toEqual([
      { voucherSubjectId: null, voucherSubjectName: null, covenantId: null, covenantName: null },
      { ...historical, voucherSubjectId: null, covenantId: null },
    ]);
    expect(linked.voucherSubjectId).toBe('91');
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
