import { describe, expect, it } from 'vitest';
import {
  access, chargeIssue, cloneBill, declareAmount, linePatch, prepare, refreshed, totalVolume, validReceipt,
  type Access, type Bill, type Line, type Packing,
} from '/@/api/business/finance/importbill/importbill-model';

function permissions(exclude: string[] = []): Access {
  const omitted = new Set(exclude);
  return {
    permissionsReady: true,
    hasPermission: (permission) => !omitted.has(permission),
    canViewField: (catalog, key) => !omitted.has('view.' + catalog + '.' + key),
    canEditField: (catalog, key) => !omitted.has('edit.' + catalog + '.' + key),
  };
}

function line(id = '9007199254740996'): Line {
  return {
    sourceId: id, sourceVersion: 7, sourceNumber: 'IN-1', sourceBatch: 'B-1', sourceQty: '2.5000000001',
    customsCode: 'HS', customsName: ' 样布 ', reportUnit: '米', declareQty: '2.125', declarePrice: '4.99',
    declareCurrency: 'usd', declareAmount: '0.01',
    packing: [
      { containerNo: 'ABC', blNo: '001', boxQty: 1, volume: '0.100001', grossWeight: '3.1', netWeight: '3' },
      { containerNo: 'DEF', boxQty: 1, volume: '0.2' },
    ],
  };
}
function bill(status = '草稿'): Bill {
  return {
    id: '9007199254740997', version: 9, status, number: 'IB-1', billDate: '2026-12-31', voyage: 'V1',
    departurePortId: '21', departurePortName: '起运港', arrivalPortId: '22', arrivalPortName: '到达港',
    remark: '测试', lines: [line()], extensions: { ext_key: ['不可回传'] }, fees: [{ id: '99', number: 'TF-1', status: '已作废' }],
  };
}

describe('进口单授权和单据状态', () => {
  it('拥有对应授权时保留新增、草稿修改、审核作废、反审和转费用入口', () => {
    const user = permissions();
    expect(access(user).create).toBe(true);
    expect(access(user, bill())).toMatchObject({ edit: true, replace: true, operations: ['approve', 'void'] });
    expect(access(user, bill('已审核'))).toMatchObject({ edit: false, operations: ['charge', 'unapprove'], showFees: true });
    expect(access(user, bill('已作废'))).toMatchObject({ edit: false, operations: [] });
  });
  it('本人无新建权仍可修改授权草稿。缺少某一新增目录不影响原单阶段', () => {
    const user = permissions(['finance:importbill:add', 'edit.financeImportBillPackingCreate.blNo']);
    expect(access(user).create).toBe(false);
    expect(access(user, bill()).replace).toBe(true);
    expect(access(permissions(['edit.financeImportBillLineCreate.declarePrice'])).create).toBe(false);
    expect(access(permissions(['edit.financeImportBillLine.declarePrice'])).create).toBe(true);
  });
  it('入口、来源、库存、档案和字段权任一不足均不能借按钮办理', () => {
    for (const denied of ['finance:importbill:query', 'finance:importbill:source', 'supply:inbound:inventory',
      'supply:inbound:query', 'basic:warehouse:query', 'basic:trade:query', 'view.basicWarehouse.code',
      'view.supplyInbound.warehouseId', 'view.financeImportBill.lines', 'view.financeImportBillLine.sourceQty']) {
      expect(access(permissions([denied])).create, denied).toBe(false);
      expect(access(permissions([denied]), bill('已审核')).operations, denied).toEqual([]);
    }
    const user = permissions();
    user.permissionsReady = false;
    expect(access(user, bill()).operations).toEqual([]);
    expect(access(user).create).toBe(false);
    expect(access(permissions(), { ...bill(), lines: undefined }).edit).toBe(false);
  });
  it('转费用须有目标来源、目标填写及多批体积查看权，反审保留独立授权', () => {
    const row = bill('已审核');
    row.lines!.push(line('92'));
    for (const denied of ['finance:tradefee:add', 'finance:tradefee:source', 'finance:tradefee:query', 'finance:importbill:charge',
      'edit.financeTradeFeeCreate.feeId', 'view.financeTradeFee.feeName', 'view.financeImportBill.fees',
      'view.financeImportBillPacking.volume', 'edit.financeTradeFeeCreate.volume']) {
      expect(access(permissions([denied]), row).operations, denied).toEqual(['unapprove']);
    }
    expect(access(permissions(['view.financeImportBillPacking.volume']), bill('已审核')).operations).toContain('charge');
    expect(access(permissions(['view.financeImportBillLine.declarePrice']), bill()).operations).toEqual(['void']);
  });
});

describe('报关和装箱提交边界', () => {
  it('仅按真实来源版本和可写字段构造请求，过滤原单、计算值和已关联费用', () => {
    const row = bill();
    const result = prepare(row, undefined, permissions());
    expect(result.issue).toBeUndefined();
    expect(result.body?.lines?.[0]).toEqual({
      sourceId: '9007199254740996', sourceVersion: 7, customsCode: 'HS', customsName: '样布', reportUnit: '米',
      declareQty: '2.125', declarePrice: '4.99', declareCurrency: 'USD', packing: row.lines![0].packing,
    });
    for (const key of ['number', 'status', 'id', 'version', 'fees', 'departurePortName', 'arrivalPortName', 'extensions']) {
      expect(result.body).not.toHaveProperty(key);
    }
    const item = line();
    Object.assign(item.packing![0], { id: '92', cash: '不得回传' });
    expect(linePatch(item).packing![0]).not.toHaveProperty('cash');
    expect(linePatch(item).packing![0]).not.toHaveProperty('id');
  });
  it('隐藏明细不可被整组替换，单头其他授权修改不误传明细', () => {
    const original = bill();
    const draft = cloneBill(original);
    draft.remark = '';
    const user = permissions(['view.financeImportBillLine.declarePrice']);
    expect(prepare(draft, original, user).body).toEqual({ id: original.id, version: 9, remark: null });
    draft.lines![0].packing![0].volume = '9';
    expect(original.lines![0].packing![0].volume).toBe('0.100001');
    expect(prepare(draft, original, user).body).toBeUndefined();
    expect(prepare(original, original, user, true).body).toBeUndefined();
    expect(prepare(original, original, permissions(), true).body?.lines).toHaveLength(1);
  });
  it('锁后核对所需的重复来源、日期、箱号和重量在提交前给出明确提示', () => {
    const check = (item: Bill) => expect(prepare(item, undefined, permissions()).issue).toBeTruthy();
    const row = bill();
    check({ ...row, lines: [line(), line()] });
    check({ ...row, lines: [] });
    check({ ...row, etd: '2026-12-10', eta: '2026-12-01' });
    check({ ...row, arrivalPortId: row.departurePortId });
    for (const change of [{ volume: '0' }, { volume: '1.0000001' }, { boxQty: 0 }, { containerNo: ' def ' }, { netWeight: '3.2' }]) {
      const changed = bill();
      Object.assign(changed.lines![0].packing![0], change);
      check(changed);
    }
  });
  it('十进制计算保留六位体积、舍入到分，不允许浮点近似值突破精度上限', () => {
    expect(declareAmount({ ...line(), declareQty: '1', declarePrice: '1.005' })).toBe('1.01');
    expect(totalVolume(line())).toBe('0.300001');
    const test = bill('已审核');
    expect(chargeIssue(test, '21', '42.19')).toBe('');
    expect(chargeIssue(test, '21', '42.191')).toBeTruthy();
    const empty: Packing[] = [];
    test.lines!.push({ ...line('91'), packing: empty });
    expect(chargeIssue(test, '21', '42.19')).toContain('体积');
    empty.push({ containerNo: 'A', boxQty: 1, volume: '1.000001' });
    expect(chargeIssue(test, '21', '42.19')).toBe('');
  });
  it('保存回读必须匹配原单、更新版本和合法状态，不能借转费用返回键替换当前进口单', () => {
    const row = bill();
    expect(validReceipt(row.id, row)).toBe(true);
    expect(validReceipt(9007199254740992)).toBe(false);
    expect(validReceipt('9223372036854775808')).toBe(false);
    expect(validReceipt(row.fees![0].id, row)).toBe(false);
    expect(refreshed(row, row.id, row.version)).toBe(false);
    expect(refreshed({ ...row, version: 10 }, row.id, row.version)).toBe(true);
    expect(refreshed({ ...row, status: undefined, version: 10 }, row.id, row.version)).toBe(false);
    expect(refreshed({ ...row, id: '91', version: 10 }, row.id, row.version)).toBe(false);
  });
});
