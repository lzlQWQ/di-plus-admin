import { describe, expect, it } from 'vitest';
import { allowedSources, availableActions } from '/@/constants/business/stock/transport/transport-const';

describe('预约与装运', () => {
  it('预约入库分离转单和撤转，不能直接标记完结', () => {
    expect(availableActions('INBOUND', 'APPROVED')).toEqual(['convert', 'unapprove']);
    expect(availableActions('INBOUND', 'CONVERTED')).toEqual(['cancelConversion']);
    expect(availableActions('INBOUND', 'DRAFT')).not.toContain('convert');
  });
  it('只有已派工才可完结，已完结先撤销完结', () => {
    expect(availableActions('DISPATCH', 'APPROVED')).toEqual(['dispatch', 'unapprove']);
    expect(availableActions('DISPATCH', 'ASSIGNED')).toEqual(['finish', 'recall']);
    expect(availableActions('DISPATCH', 'FINISHED')).toEqual(['reopen']);
    expect(availableActions('CABINET', 'ASSIGNED')).toEqual([]);
  });
  it('区分来源范围，字段失权和终止状态不提供动作', () => {
    expect(allowedSources.CABINET).toEqual(['SALE', 'PACKING', 'FABRIC', 'ACCESSORY']);
    expect(allowedSources.AIR).toEqual(['PURCHASE']);
    expect(allowedSources.BOOKING).toEqual(['LOT']);
    expect(allowedSources.PLAN).toEqual(['ALLOCATE']);
    expect(availableActions(undefined, 'APPROVED')).toEqual([]);
    expect(availableActions('AIR', 'VOID')).toEqual([]);
  });
});
