import { describe, expect, it } from 'vitest';
import { measureAccess } from '/@/api/business/product/item/item-measure-model';
import { boxRights } from '/@/api/business/product/item/item-packing-model';
import type { Item } from '/@/api/business/product/item/item-model';
import {
  canAddTech,
  duplicateConsumption,
  techGroups,
  techIssue,
  techOptions,
  techPatch,
  techResource,
  techRights,
  techSection,
} from '/@/api/business/product/item/item-tech-model';

const allow = () => true;
const technical = { permissionsReady: true, canViewField: allow, canEditField: allow, hasPermission: allow };
const longId = '8973123456789777701';
const item: Item = {
  id: '42',
  version: 8,
  sizes: [
    { code: 'S', name: '小', sortOrder: 1 },
    { code: 'M', name: '中', sortOrder: 2, disabledFlag: true },
  ],
  colors: [{ code: '14', name: '海蓝', sortOrder: 1 }],
  materials: [
    { id: longId, materialId: '5', sourceVersion: 1, snapshot: { code: 'ML01', name: '棉布', colors: ['靛蓝'], specs: [{ name: '145cm' }] } },
    { id: '8', materialId: '6', sourceVersion: 1, snapshot: { name: '里布', colors: ['灰'] } },
    { materialId: '7', sourceVersion: 1, snapshot: { name: '未保存用料' } },
  ],
};

describe('款号配色、包装、洗唛及费用', () => {
  it('正式款技术资料保存另需编辑权，包装、成品尺寸和装箱的独立审撤不受限', () => {
    const role = { ...technical, hasPermission: (key: string) => key !== 'product:item:editFormalItem' };
    const sheets = (designFlag: boolean) => [techRights(role, 'pack', { designFlag }),
      measureAccess(role, 'customer', { designFlag }), boxRights(role, { designFlag })];
    for (const sheet of sheets(false)) expect(sheet).toMatchObject({ visible: true, save: false, approve: true, revoke: true });
    for (const sheet of sheets(true)) expect(sheet.save).toBe(true);
    const neither = { ...technical, hasPermission: (key: string) => !key.endsWith('Item') };
    for (const sheet of [techRights(neither, 'pack'), measureAccess(neither, 'customer'), boxRights(neither)]) {
      expect(sheet).toMatchObject({ visible: false, save: false, approve: false, revoke: false });
    }
  });
  it('包装子款须有套装组成及至少一个名称字段，旧主包装仍可独立维护', () => {
    const noParts = techRights({ ...technical, canViewField: (_, key) => key !== 'parts' }, 'standard');
    expect(noParts.view('packPartId')).toBe(false);
    expect(noParts.canRemove).toBe(true);
    expect(techRights({ ...technical, canViewField: (r, k) => r !== 'productItem' || !['code', 'name'].includes(k) }, 'standard').view('packPartId')).toBe(false);
    expect(techPatch('standard', { packPartId: longId }, undefined, allow)).toEqual({ packPartId: longId });
    expect(techPatch('paper', { packPartId: longId }, undefined, allow)).toEqual({});
  });
  it('包装与费用审核撤审四项操作分别授权，审核不依赖编辑权，缺本组字段查看权则禁止', () => {
    const reviewer = {
      ...technical,
      hasPermission: (code: string) =>
        ['product:item:query', 'product:item:queryFormalItem', 'product:item:queryDesignItem', 'product:item:techQuery', 'product:item:packApprove', 'product:item:feeRevoke'].includes(code),
    };
    expect(techRights(reviewer, 'pack')).toMatchObject({ approve: true, revoke: false, save: false });
    expect(techRights(reviewer, 'fee')).toMatchObject({ approve: false, revoke: true, save: false });
    expect(techRights({ ...reviewer, canViewField: (_, key) => key !== 'picture' }, 'pack').approve).toBe(false);
    expect(techRights({ ...technical, canViewField: (_, key) => key !== 'approvedFlag' }, 'fee')).toMatchObject({
      visible: true,
      approve: false,
      revoke: false,
      save: false,
    });
    expect(techRights(technical, 'wash').approve).toBe(false);
  });
  it('纸样审核和来源字段均须授权，图样不可越组提交原件', () => {
    expect(techRights({ ...technical, hasPermission: (code) => !code.endsWith('paperApprove') }, 'paper')).toMatchObject({
      approve: false,
      revoke: true,
    });
    const restricted = { ...technical, canViewField: (resource: string, field: string) => resource !== 'productItemTechPaper' || field !== 'code' };
    expect(techRights(restricted, 'pattern').view('paperId')).toBe(false);
    expect(techRights(technical, 'pattern').view('paperFile')).toBe(false);
    expect(techPatch('pattern', { paperId: longId, paperFile: '123' }, undefined, allow)).toEqual({ paperId: longId });
  });
  it('包装按整件配发，报关税号保留前导零，洗唛成分不可越权提交', () => {
    const pack = { name: '套包', schemeName: '春季', styleColor: '14', issueQty: '1.2' };
    expect(techIssue('standard', pack, allow)).toContain('整数');
    expect(techIssue('standard', { ...pack, issueQty: '0' }, allow)).toBeUndefined();
    expect(techIssue('standard', { ...pack, issueQty: null }, allow)).toBeUndefined();
    expect(canAddTech('customs', (key) => key !== 'customsUnit')).toBe(false);
    expect(techPatch('customs', { code: '0001', tagRate: '0.100000' }, undefined, allow)).toEqual({ code: '0001', tagRate: '0.1' });
    expect(techPatch('wash', { washSymbol: '阴干', composition: '全棉' }, undefined, (k) => k !== 'composition')).toEqual({ washSymbol: '阴干' });
  });
  it('组字段、动态列和权限互相独立', () => {
    expect(techGroups.map(techSection)).toEqual([
      'techConsumption',
      'techPack',
      'techWash',
      'techFee',
      'techStandard',
      'techCustoms',
      'techPaper',
      'techPattern',
    ]);
    expect(techGroups.map(techResource)).toEqual([
      'productItemTechConsumption',
      'productItemTechPack',
      'productItemTechWash',
      'productItemTechFee',
      'productItemTechStandard',
      'productItemTechCustoms',
      'productItemTechPaper',
      'productItemTechPattern',
    ]);
    for (const key of ['product:item:query', 'product:item:techQuery']) {
      const rights = techRights({ ...technical, hasPermission: (permission) => permission !== key }, 'pack');
      expect(rights.visible).toBe(false);
      expect(rights.write('name', true)).toBe(false);
    }
    expect(techRights({ ...technical, permissionsReady: false }, 'fee').visible).toBe(false);
    for (const key of ['product:item:update', 'product:item:techSave']) {
      const rights = techRights({ ...technical, hasPermission: (permission) => permission !== key }, 'fee');
      expect(rights.visible).toBe(true);
      expect(rights.write('price', false)).toBe(false);
      expect(rights.canRemove).toBe(false);
    }
  });
  it('修改权不能用于新增费用，缺必填列时不允许新建，缺任意列修改权时不能移除旧行', () => {
    const rights = techRights({ ...technical, canEditField: (resource, key) => resource === 'productItemTechFee' && key === 'price' }, 'fee');
    expect(rights.write('price', false)).toBe(true);
    expect(canAddTech('fee', (key) => rights.write(key, true))).toBe(false);
    expect(rights.canRemove).toBe(false);
    const denied = techRights({ ...technical, canViewField: (resource, key) => resource !== 'productItem' || key !== 'materials' }, 'consumption');
    expect(denied.visible).toBe(false);
    expect(denied.view('materialLineId')).toBe(false);
    expect(denied.write('colorNumber', true)).toBe(false);
    expect(canAddTech('consumption', (key) => denied.write(key, true))).toBe(false);
    expect(canAddTech('consumption', (key) => key === 'materialLineId' || key === 'styleSize')).toBe(true);
  });
  it('选项来自已保存用料快照及本款色码，不显示行主键，停用值仅保留回显', () => {
    const options = techOptions(item, {}, 'materialLineId');
    expect(options.map((option) => option.value)).toEqual([longId, '8']);
    expect(options[0].label).not.toContain(longId);
    const split = techOptions({ ...item, materials: [{ ...item.materials![0], styleColor: '14', styleSize: 'S' }] }, {}, 'materialLineId');
    expect(split[0].label).toContain('款色 14 · 款码 S');
    expect(techOptions(item, { materialLineId: longId }, 'specName')).toEqual([{ label: '145cm', value: '145cm' }]);
    expect(techOptions(item, { materialLineId: '8' }, 'colorNumber')).toEqual([{ label: '灰', value: '灰' }]);
    expect(techOptions(item, {}, 'colorNumber')).toEqual([]);
    expect(techOptions(item, {}, 'styleSize').map((o) => o.value)).toEqual(['S']);
    expect(techOptions(item, { styleSize: 'M' }, 'styleSize').map((o) => o.value)).toEqual(['S', 'M']);
    expect(techOptions(item, {}, 'styleColor')).toEqual([{ value: '14', label: '14 · 海蓝' }]);
  });
  it('差异提交保留其他字段，只清空明确变空的授权字段，复制不带主键、预览地址和原动态值', () => {
    const before = {
      id: longId,
      name: '水洗标',
      picture: '23',
      country: '中国',
      remark: '说明',
      code: '1',
      pictureFile: { fileUrl: 'preview' },
      rowExtensions: { k: ['v'] },
    };
    expect(techPatch('wash', { ...before, remark: '  ', picture: null, code: ' 2 ', name: '忽略' }, before, (key) => key !== 'name')).toEqual({
      id: longId,
      remark: null,
      picture: null,
      code: '2',
      clearFields: ['picture', 'remark'],
    });
    expect(techPatch('pack', before, undefined, (key) => key !== 'remark')).toEqual({ name: '水洗标', picture: '23' });
    expect(techPatch('wash', before, before, allow)).toEqual({ id: longId });
    expect(techPatch('fee', { name: '测试', price: '0' }, undefined, allow)).toEqual({ name: '测试', price: '0' });
    expect(techPatch('fee', { price: '0001.00' }, { id: longId, price: '1' }, allow)).toEqual({ id: longId });
  });
  it('配色分码以用料行、方案、款色、款码查重，保留不同尺码或方案', () => {
    const row = { styleColor: '001', styleSize: 'S', materialLineId: longId, schemeName: '春装' };
    expect(duplicateConsumption([row, { ...row, schemeName: '春装 ' }])).toContain('第 2 行');
    expect(duplicateConsumption([row, { ...row, styleSize: 'L' }, { ...row, schemeName: '冬装' }, { ...row, materialLineId: '12' }])).toBeUndefined();
    expect(techIssue('consumption', { materialLineId: longId }, allow)).toContain('款色');
    expect(techIssue('consumption', { styleColor: '01' }, allow)).toContain('用料');
  });
  it('零金额合法、用量必须为正，精度与后端一致', () => {
    const line = { styleSize: 'M', materialLineId: longId, quantity: '0.00000011', price: '99999999999999.9999', lossRate: '100.00000000' };
    expect(techIssue('consumption', line, allow)).toBeUndefined();
    for (const invalid of [
      { quantity: '0.00000000' },
      { quantity: '1.123456789' },
      { price: '0.00001' },
      { price: '123456789012345' },
      { lossRate: '100.00000001' },
    ]) {
      expect(techIssue('consumption', { ...line, ...invalid }, allow)).toBeTruthy();
    }
    expect(techIssue('fee', { name: '运费', price: '0' }, allow)).toBeUndefined();
    expect(techIssue('fee', { name: '运费' }, allow)).toContain('金额');
    expect(techIssue('pack', { name: ' ' }, allow)).toContain('名称');
    expect(techIssue('wash', { name: '标', code: 'A'.repeat(81) }, allow)).toContain('80');
  });
});
