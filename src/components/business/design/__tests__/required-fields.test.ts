import { describe, expect, it } from 'vitest';
import type { Appearance } from '../page-design';
import { companyRuleAvailable, isRequired, missingRequired, setRequired, setServerValidation, systemRequired } from '../required-fields';

const layout = (): Appearance => ({ order: [], hidden: [], formHidden: [], buttons: [] });

describe('公司主字段必填', () => {
  it('异常费用单互斥来源不提供整单校验，两个图片位仍独立可配', () => {
    for (const field of ['fabricPurchaseId', 'accessoryPurchaseId', 'processId', 'processInId']) {
      expect(companyRuleAvailable('financePayableexpense', field)).toBe(false);
      expect(companyRuleAvailable('cooperationProcess', field)).toBe(true);
    }
    for (const field of ['imageFileId1', 'imageFileId2', 'remark']) {
      expect(companyRuleAvailable('financePayableexpense', field)).toBe(true);
    }
  });
  it('来料检验的抽检与条件明细不得设为全公司的强制项', () => {
    for (const resource of ['supplyFabricQuality', 'supplyAccessoryQuality']) {
      expect(companyRuleAvailable(resource, 'qualityCustomerId')).toBe(true);
      for (const key of ['samplingLevel', 'qualityLevel', 'sampleQuantity', 'rolls', 'flaws', 'tests']) {
        expect(companyRuleAvailable(resource, key)).toBe(false);
      }
    }
  });
  it('区分系统强制和可选主字段，不把分类或供应商跨模块锁死', () => {
    expect(systemRequired('productItem', 'name')).toBe(true);
    expect(systemRequired('productItem', 'categoryId')).toBe(false);
    expect(systemRequired('materialAccessory', 'categoryId')).toBe(true);
    expect(systemRequired('materialItem', 'purchaseUnitId')).toBe(true);
    expect(systemRequired('productionOrder', 'partyId')).toBe(true);
    expect(systemRequired('fabricRequisition', 'partyId')).toBe(false);
    expect(systemRequired('fabricRequisition', 'requestType')).toBe(true);
    expect(systemRequired('accessoryPurchase', 'deliveryDate')).toBe(true);
  });

  it('兼容未配置的旧布局，必填与隐藏互斥，重新开启时默认恢复后端校验', () => {
    const page = layout();
    expect(isRequired(page, 'remark')).toBe(false);
    page.formHidden.push('remark');
    setRequired(page, 'remark', true);
    expect(isRequired(page, 'remark')).toBe(false);
    page.formHidden = [];
    setRequired(page, 'remark', true);
    setServerValidation(page, 'remark', false);
    expect(page.clientOnlyFields).toEqual(['remark']);
    expect(missingRequired(page, { remark: '  ' }, undefined, () => true)).toBe('remark');
    setRequired(page, 'remark', false);
    setRequired(page, 'remark', true);
    expect(page.clientOnlyFields).toEqual([]);
    expect(page.requiredFields).toEqual(['remark']);
  });

  it('新增不允许空值，忽略不可写字段，保留零值和历史空值，拒绝清空已填项', () => {
    const page = { ...layout(), requiredFields: ['remark', 'costPrice', 'colors'] };
    const writable = (key: string) => key !== 'remark';
    const draft = { costPrice: 0, colors: [] };
    expect(missingRequired(page, draft, undefined, writable)).toBe('colors');
    expect(missingRequired(page, draft, {}, writable)).toBeUndefined();
    expect(missingRequired(page, draft, { colors: ['red'] }, writable)).toBe('colors');
    expect(missingRequired(page, { costPrice: '0', colors: ['red'] }, undefined, writable)).toBeUndefined();
  });
});
