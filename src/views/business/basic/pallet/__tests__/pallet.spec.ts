import { describe, expect, it } from 'vitest';
import { palletChanges } from '/@/api/business/basic/pallet/pallet-model';

describe('托盘主档差异', () => {
  it('清空仓位显式发 null，不覆盖未授权的备注', () => {
    expect(palletChanges({ remark: '改动' }, { warehouseId: '1', locationId: '2', remark: '原值' }, (key) => key !== 'remark')).toEqual({
      warehouseId: null,
      locationId: null,
    });
  });
  it('有修改权可改自动码，旧码保留前导零和大小写', () => {
    const before = { code: 'B', autoCode: true };
    expect(palletChanges({ code: 'A' }, before, () => true)).toEqual({ code: 'A' });
    expect(palletChanges({ code: 'A' }, before, () => false)).toEqual({});
    expect(palletChanges({ code: 'B' }, before, () => true)).toEqual({});
    expect(palletChanges({ code: ' 002a ' }, {}, () => true)).toEqual({ code: '002a' });
  });
  it('去除无意义空白并忽略数量和审计属性', () => {
    expect(palletChanges({ name: ' 南区 ', quantity: 10, createByName: '张' }, { name: '南区' }, () => true)).toEqual({});
  });
  it('直接换仓和库位只发一次差异，同仓移位不发送数量或未改的仓库', () => {
    const before = { warehouseId: '1', locationId: '11', boxCount: 0, quantity: 0 };
    expect(palletChanges({ warehouseId: '2', locationId: '22' }, before, () => true)).toEqual({ warehouseId: '2', locationId: '22' });
    expect(palletChanges({ warehouseId: '2' }, before, () => true)).toEqual({ warehouseId: '2', locationId: null });
    expect(palletChanges({ warehouseId: '1', locationId: '12', quantity: 7 }, before, () => true)).toEqual({ locationId: '12' });
  });
});
