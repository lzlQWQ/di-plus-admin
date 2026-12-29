import { describe, expect, it } from 'vitest';
import { palletChanges } from '/@/api/business/basic/pallet/pallet-model';

describe('托盘主档差异', () => {
  it('清空仓位显式发 null，不覆盖未授权的备注', () => {
    expect(palletChanges({ remark: '改动' }, { warehouseId: '1', locationId: '2', remark: '原值' }, (key) => key !== 'remark')).toEqual({
      warehouseId: null,
      locationId: null,
    });
  });
  it('系统编码不回写，旧码保留前导零和大小写', () => {
    expect(palletChanges({ code: 'A' }, { code: 'B', autoCode: true }, () => true)).toEqual({});
    expect(palletChanges({ code: ' 002a ' }, {}, () => true)).toEqual({ code: '002a' });
  });
  it('去除无意义空白并忽略数量和审计属性', () => {
    expect(palletChanges({ name: ' 南区 ', quantity: 10, createByName: '张' }, { name: '南区' }, () => true)).toEqual({});
  });
});
