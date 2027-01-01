import { describe, it, expect } from 'vitest';
import {
  appliesRequired,
  canEditProcesses,
  canReadProcesses,
  processText,
  validProcessIds,
  canOpenReturn,
  canSelectReturns,
  draftPatch,
  fitsReturn,
  isDirectReceipt,
  requiredFor,
  returnBalance,
  targetKind,
  transfers,
  transitions,
  type IncomingRow,
} from '/@/api/business/stock/incoming/incoming-model';

describe('客供来料加工', () => {
  it('直接收货不传做板来源，必须填写工序、工艺说明和批次条码', () => {
    const direct = requiredFor('RECEIPT', true);
    expect(direct).toEqual(expect.arrayContaining(['customerId', 'processId', 'processRemark', 'barcode', 'price']));
    expect(direct).not.toContain('sourceId');
    const patch = draftPatch(
      { kind: 'RECEIPT', customerId: '905', processId: '806', processRemark: '锁边', barcode: '00006', price: '0', sourceId: '99', boardId: '78' },
      {},
      () => true,
      true
    );
    expect(patch).toEqual({ customerId: '905', processId: '806', processRemark: '锁边', barcode: '00006', price: '0' });
  });
  it('来源被隐藏时不能将按板收货误作直收', () => {
    expect(isDirectReceipt({ kind: 'RECEIPT' }, () => true)).toBe(true);
    expect(isDirectReceipt({ kind: 'RECEIPT' }, (key) => key !== 'sourceId')).toBe(false);
    expect(isDirectReceipt({ kind: 'RECEIPT' }, (key) => key !== 'boardId')).toBe(false);
    expect(isDirectReceipt({ kind: 'RECEIPT', sourceId: '123' }, () => true)).toBe(false);
    expect(isDirectReceipt({ kind: 'RECEIPT', boardId: '123' }, () => true)).toBe(false);
    expect(isDirectReceipt({ kind: 'BOARD' }, () => true)).toBe(false);
  });
  const allow = () => true;
  const settled: IncomingRow = {
    id: '9007199254740999',
    version: 7,
    status: 'POSTED',
    kind: 'SHIPMENT',
    quantity: '10',
    available: '0',
    returned: '3',
    returnReserved: '2',
  };
  it('已结清仍有五件可退，草稿或审核中的占用不得重复使用', () => {
    expect(returnBalance(settled, allow, allow)).toBe('5');
    expect(returnBalance({ ...settled, returnReserved: '7', available: '10' }, allow, allow)).toBeUndefined();
    expect(returnBalance({ ...settled, returned: '10', returnReserved: '0' }, allow, allow)).toBeUndefined();
    expect(returnBalance({ ...settled, returnReserved: '0' }, allow, allow)).toBe('7');
    expect(fitsReturn('5', '5')).toBe(true);
    expect(fitsReturn('5.000001', '5')).toBe(false);
  });
  it('可退量计算和输入校验保留十二位整数与六位小数精度', () => {
    const left = returnBalance(
      { ...settled, quantity: '999999999999.999999', returned: '999999999999.999997', returnReserved: '0.000001' },
      allow,
      allow
    );
    expect(left).toBe('0.000001');
    expect(fitsReturn('0.000001', left)).toBe(true);
    for (const bad of ['0', '0.000002', '0.0000001', '-1', '', 'NaN', 'Infinity', null, undefined]) {
      expect(fitsReturn(bad, left)).toBe(false);
    }
  });
  it('查询权、退货权和任一来源数量查看权被收回，均不再展示余额或进入退货', () => {
    for (const missing of ['query', 'return']) {
      const can = (key: string) => key !== missing;
      expect(canSelectReturns(can, allow)).toBe(false);
      expect(returnBalance(settled, can, allow)).toBeUndefined();
      expect(canOpenReturn(settled, settled, can, allow)).toBe(false);
    }
    for (const missing of ['kind', 'status', 'quantity', 'returnReserved', 'returned', 'available', 'number', 'warehouseId', 'customerId']) {
      const view = (key: string) => key !== missing;
      expect(canSelectReturns(allow, view)).toBe(false);
      expect(returnBalance(settled, allow, view)).toBeUndefined();
      expect(canOpenReturn(settled, settled, allow, view)).toBe(false);
    }
  });
  it('打开退货必须复核来源主键、版本、类型、已过账状态和当前余额', () => {
    expect(canOpenReturn(settled, { ...settled }, allow, allow)).toBe(true);
    const invalid: Partial<IncomingRow>[] = [
      { id: '9007199254740998' },
      { version: 8 },
      { kind: 'RETURN' },
      { status: 'APPROVED' },
      { status: 'REVERSED' },
      { returned: undefined },
      { returnReserved: '' },
      { returnReserved: '7' },
      { returned: '-1' },
      { quantity: 'NaN' },
    ];
    for (const change of invalid) {
      expect(canOpenReturn(settled, { ...settled, ...change }, allow, allow)).toBe(false);
    }
    expect(fitsReturn('1', undefined)).toBe(false);
  });
  it('发货可以退回或结算，退货过账后另选结算生成抵减单', () => {
    expect(transfers.SHIPMENT).toEqual(['return', 'settle']);
    expect(targetKind('settle', 'RETURN')).toBe('CREDIT');
    expect(targetKind('settle', 'SHIPMENT')).toBe('SETTLEMENT');
    expect(transfers.CREDIT).toEqual([]);
  });
  it('收货转入只提交批次与业务字段，不带出客户、工价或旧单号', () => {
    const patch = draftPatch(
      { kind: 'RECEIPT', number: 'IC-1', customerId: '981', price: '6.0', barcode: '00006', quantity: '1.000001', remark: '隐藏' },
      {},
      (k) => k !== 'remark'
    );
    expect(patch).toEqual({ barcode: '00006', quantity: '1.000001' });
    expect(requiredFor('RECEIPT')).toContain('barcode');
  });
  it('无权修改、显式清空、空字符串及价格零分别处理', () => {
    const old = { id: '9007199254740995', version: 0, remark: '原备注', customerItem: 'A', price: '5.0', part: '左' };
    expect(
      draftPatch({ ...old, kind: 'BOARD', customerItem: 'B', price: '0', remark: '', part: undefined }, old, (k) => k !== 'customerItem')
    ).toEqual({ price: '0', remark: '', part: null });
    expect(draftPatch({ ...old, kind: 'BOARD' }, old, () => true)).toEqual({});
  });
  it('状态不允许跳过审核、重复过账、作废后再次审核', () => {
    expect(transitions.DRAFT).toEqual(['approve', 'cancel']);
    expect(transitions.APPROVED).toEqual(['post', 'unapprove']);
    expect(transitions.POSTED).toEqual(['reverse']);
    expect(transitions.CANCELLED).toEqual([]);
    expect(transitions.REVERSED).toEqual([]);
  });
});

describe('客供来料工序关联', () => {
  const ids = ['9007199254740997', '9007199254740993'];
  const labels = { [ids[0]]: 'LA · 同名', [ids[1]]: 'LB · 同名' };
  const old: IncomingRow = { id: '9007199254740999', version: 2, kind: 'BOARD', incomingProcessIds: ids, incomingProcessLabels: labels };
  const rights = { permissionsReady: true, hasPermission: () => true, canViewField: () => true };
  const yes = () => true;
  it('只处理完整授权，缺少档案或来料字段时不可展开', () => {
    expect(canReadProcesses(rights)).toBe(true);
    expect(canReadProcesses({ ...rights, permissionsReady: false })).toBe(false);
    for (const permission of ['process:incoming:query', 'stock:incoming:query']) {
      expect(canReadProcesses({ ...rights, hasPermission: (op) => op !== permission })).toBe(false);
    }
    for (const key of ['code', 'name', 'enabled', 'incomingProcessIds']) {
      expect(canReadProcesses({ ...rights, canViewField: (_, field) => field !== key })).toBe(false);
    }
  });
  it('按原键顺序回显历史文字，拒绝残缺映射和主键替代', () => {
    expect(processText(old)).toBe('LA · 同名、LB · 同名');
    expect(processText({ ...old, incomingProcessIds: [...ids].reverse() })).toBe('LB · 同名、LA · 同名');
    for (const map of [undefined, { [ids[0]]: 'LA · 同名' }, { ...labels, [ids[1]]: ids[1] }]) {
      const row = { ...old, incomingProcessLabels: map };
      expect(processText(row)).toBe('');
      expect(canEditProcesses(row)).toBe(false);
      expect(draftPatch({ ...row, incomingProcessIds: [] }, row, yes)).toEqual({});
    }
  });
  it('根单允许新增、显式清空、重排，输入不变或拒绝写权时省略', () => {
    expect(draftPatch({ kind: 'BOARD', incomingProcessIds: ids }, {}, yes)).toEqual({ incomingProcessIds: ids });
    expect(draftPatch({ kind: 'RECEIPT', incomingProcessIds: ids }, {}, yes, true)).toEqual({ incomingProcessIds: ids });
    expect(draftPatch({ ...old, incomingProcessIds: [...ids] }, old, yes)).toEqual({});
    expect(draftPatch({ ...old, incomingProcessIds: [...ids].reverse() }, old, yes)).toEqual({ incomingProcessIds: [...ids].reverse() });
    expect(draftPatch({ ...old, incomingProcessIds: [] }, old, yes)).toEqual({ incomingProcessIds: [] });
    expect(draftPatch({ ...old, incomingProcessIds: undefined }, old, yes)).toEqual({ incomingProcessIds: [] });
    expect(draftPatch({ ...old, incomingProcessIds: [] }, old, (field) => field !== 'incomingProcessIds')).toEqual({});
    expect(draftPatch({ ...old, incomingProcessIds: ids }, { ...old, incomingProcessIds: undefined }, yes)).toEqual({});
  });
  it('按板收、发、退、结算及抵减不能从草稿覆盖来源', () => {
    for (const kind of ['RECEIPT', 'SHIPMENT', 'RETURN', 'SETTLEMENT', 'CREDIT'] as const) {
      expect(draftPatch({ ...old, kind, incomingProcessIds: [] }, old, yes)).toEqual({});
      expect(draftPatch({ kind, incomingProcessIds: ids }, {}, yes)).toEqual({});
    }
  });
  it('公司必填兼容历史空数组，不改变直收本厂工序要求', () => {
    const key = 'incomingProcessIds';
    expect(requiredFor('RECEIPT', true)).toContain('processId');
    expect(requiredFor('RECEIPT', true)).not.toContain(key);
    expect(appliesRequired(key, {})).toBe(true);
    expect(appliesRequired(key, old)).toBe(true);
    expect(appliesRequired(key, { ...old, incomingProcessIds: [] })).toBe(false);
    expect(canEditProcesses({ ...old, incomingProcessIds: [] })).toBe(true);
  });
  it('仅接受不重复的正整数长主键，每单最多 50 道', () => {
    expect(validProcessIds(ids)).toBe(true);
    expect(validProcessIds(['9223372036854775807'])).toBe(true);
    const limit = Array.from({ length: 50 }, (_, index) => String(index + 1));
    expect(validProcessIds(limit)).toBe(true);
    for (const invalid of [[...limit, '51'], [...ids, ids[0]], ['0'], ['-1'], ['01'], ['同名'], ['9223372036854775808']]) {
      expect(validProcessIds(invalid)).toBe(false);
    }
  });
});
