import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { useArchiveTabs } from '../archive-tabs';

describe('档案页签', () => {
  it.each(['materialItem', 'materialAccessory'])('%s 只显示有权限的页签，撤权后回到首个可见页', (resource) => {
    const granted = reactive(new Set(['specifications', 'supplierCode', 'remark']));
    const { tab, tabs, revealField, resetTab } = useArchiveTabs(resource, (key) => granted.has(key));
    expect(tabs.value).toEqual(['规格明细', '采购与库存', '附件与备注']);
    expect(tab.value).toBe('规格明细');
    revealField('remark');
    expect(tab.value).toBe('附件与备注');
    revealField('purchasePrice');
    expect(tab.value).toBe('附件与备注');
    granted.delete('remark');
    expect(tab.value).toBe('规格明细');
    revealField('supplierCode');
    expect(tab.value).toBe('采购与库存');
    granted.add('name');
    expect(tab.value).toBe('采购与库存');
    resetTab();
    expect(tab.value).toBe('基本信息');
    granted.clear();
    expect(tab.value).toBe('');
    expect(tabs.value).toEqual([]);
  });

  it.each([
    ['basicCompany', 'sealFileId', '公司印章'],
    ['basicCountry', 'gspFormNo', '产地证明与标签'],
    ['materialCategory', 'inspectionMinutes', '检验与管理'],
    ['materialItem', 'units', '辅助单位'],
    ['materialAccessory', 'imageIds', '图片列表'],
  ])('%s 校验定位到 %s 所在页', (resource, key, label) => {
    const { tab, revealField } = useArchiveTabs(resource, () => true);
    revealField(key);
    expect(tab.value).toBe(label);
  });

  it('短表单不生成空页签', () => {
    expect(useArchiveTabs('basicCurrency', () => true).tabs.value).toEqual([]);
  });
});
