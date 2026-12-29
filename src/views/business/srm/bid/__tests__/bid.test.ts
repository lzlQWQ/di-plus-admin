import { describe, expect, it } from 'vitest';
import {
  bidAccess,
  canOperate,
  createPayload,
  estimate,
  needsReason,
  validateDemand,
  validateQuote,
  pickFields,
  type BidLine,
  type BidVO,
  type QuoteEntry,
  type Quote,
} from '/@/api/business/srm/bid/bid-model';

const id = '930101234567890123';
const bid: BidVO = { id, version: 0, status: 'OPEN' };
const line: BidLine = { id: '2', lineStatus: 'QUOTED', roundNo: 1, lowestQuoteId: '3' };
const entry: QuoteEntry = {
  price: '2',
  quantity: '1000',
  unitName: '件',
  currencyId: '6',
  taxIncluded: true,
  taxFee: '0',
  moldFee: '500',
  allocated: true,
  proofId: '9',
  deliveryDate: '2027-01-01',
};
const quote: Quote = { ...entry, id: '3', lineId: '2', current: true };

describe('询价需求', () => {
  it('优先定位当前人待审行，内部刷新保留已选行，不使用撤权字段推断待审状态', () => {
    const denied = new Set<string>();
    const rights = bidAccess({
      permissionsReady: true,
      hasPermission: (key: string) => !denied.has(key),
      canViewField: (_: string, key: string) => !denied.has(key),
      canEditField: () => true,
    });
    const record: BidVO = {
      ...bid,
      lines: [line, { id: '4', lineStatus: 'PENDING', pendingId: '5' }],
      events: [{ id: '5', lineId: '4', canApprove: true }],
    };
    expect(rights.initialLine(record)).toBe('4');
    expect(rights.initialLine(record, '2')).toBe('2');
    denied.add('canApprove');
    expect(rights.initialLine(record)).toBe('2');
    denied.add('lines');
    expect(rights.initialLine(record)).toBeUndefined();
    denied.add('srm:score:query');
    expect(rights.view('grade')).toBe(false);
  });
  it('分开校验三类工艺，保留超长 ID，切换类型舍弃原工艺字段', () => {
    const common = { quantity: '0.00000001', unitName: '米', categoryId: id };
    expect(validateDemand({ ...common, kind: 'EMBROIDERY', part: '前片', stitches: 5 })).toContain('图稿');
    expect(validateDemand({ ...common, kind: 'EMBROIDERY', part: '前片', stitches: 5, artworkId: '9' })).toBeUndefined();
    expect(validateDemand({ ...common, kind: 'METAL', spec: '12mm', material: '铜' })).toContain('模具');
    expect(validateDemand({ ...common, kind: 'TRIM', width: '0', technique: '包边' })).toContain('宽度');
    const payload = createPayload(
      {
        sampleId: id,
        needSample: false,
        sampleDate: '2027-01-02',
        description: '隐藏',
        lines: [{ ...common, kind: 'TRIM', width: '1.2', technique: '包边', artworkId: '9', artwork: { fileName: '草稿图' } }],
      },
      (k) => k !== 'description'
    );
    expect(payload).toEqual({ sampleId: id, needSample: false, lines: [{ ...common, kind: 'TRIM', width: '1.2', technique: '包边' }] });
  });
  it('登录未完成、附件上传撤权、来源撤权以及无比价权限分别生效', () => {
    const user = {
      permissionsReady: false,
      hasPermission: (permission: string) => !['srm:bid:compare', 'support:file:upload', 'system:user:query'].includes(permission),
      canViewField: () => true,
      canEditField: (resource: string) => resource === 'srmBidCreate',
    };
    const rights = bidAccess(user);
    expect(rights.view('bidNo')).toBe(false);
    user.permissionsReady = true;
    expect(rights.create('price')).toBe(true);
    expect(rights.write('price')).toBe(false);
    expect(rights.editableKind('EMBROIDERY')).toBe(false);
    expect(rights.editableKind('METAL')).toBe(true);
    expect(rights.view('designerName')).toBe(false);
    expect(rights.missingCreation()).toContain('设计师');
    expect(rights.view('delta')).toBe(false);
    expect(rights.view('lowestQuoteId')).toBe(false);
  });
});
describe('T09 代录与定标', () => {
  it('同批开模费计入总价，最低单价未必最低总价', () => {
    expect(estimate(entry)).toBe('2500');
    expect(estimate({ ...entry, price: '2.30', moldFee: '0' })).toBe('2300');
    expect(estimate({ ...entry, allocated: false })).toBe('2000');
  });
  it('含税时不叠加税费，未税精确加总，小数不转浮点，隐藏金额不反推', () => {
    expect(estimate({ ...entry, taxFee: '100' })).toBe('2500');
    expect(estimate({ ...entry, price: '0.00000001', quantity: '0.00000001', taxIncluded: false, taxFee: '0.2' })).toBe('500.2000000000000001');
    expect(estimate({ ...entry, taxFee: undefined })).toBeUndefined();
  });
  it('代录保留有效否值、零费用，缺凭证或单价非正禁止提交', () => {
    expect(validateQuote({ ...entry, allocated: false, moldFee: '0' })).toBeUndefined();
    expect(validateQuote({ ...entry, price: '0' })).toContain('单价');
    expect(validateQuote({ ...entry, proofId: undefined })).toContain('凭证');
    expect(pickFields({ ...entry, taxIncluded: false }, ['taxIncluded', 'price', 'taxFee'], (k) => k !== 'price')).toEqual({
      taxIncluded: false,
      taxFee: '0',
    });
  });
  it('非最低、不可比、限制、换标、驳回必须说明', () => {
    expect(needsReason('award', line, quote)).toBe(false);
    expect(needsReason('award', line, { ...quote, id: '4', delta: '0.00000000' })).toBe(false);
    expect(needsReason('award', line, { ...quote, id: '5' })).toBe(true);
    expect(needsReason('award', line, { ...quote, difference: '币种不同' })).toBe(true);
    expect(needsReason('award', line, { ...quote, state: 'LIMITED' })).toBe(true);
    expect(needsReason('change', line, quote)).toBe(true);
    expect(needsReason('approve', line, quote, false)).toBe(true);
  });
  it('在审锁报价，定标后开放转价或换标，执行后及终止单不能重提', () => {
    expect(canOperate(bid, 'reopen', line)).toBe(true);
    expect(canOperate(bid, 'award', line)).toBe(true);
    expect(canOperate(bid, 'quote', { ...line, lineStatus: 'PENDING' })).toBe(false);
    expect(canOperate(bid, 'approve', { ...line, lineStatus: 'PENDING' })).toBe(true);
    expect(canOperate(bid, 'change', { ...line, lineStatus: 'AWARDED' })).toBe(true);
    expect(canOperate(bid, 'transfer', { ...line, lineStatus: 'AWARDED' })).toBe(true);
    expect(canOperate(bid, 'transfer', { ...line, lineStatus: 'TRANSFERRED' })).toBe(false);
    expect(canOperate(bid, 'change', { ...line, lineStatus: 'TRANSFERRED' })).toBe(false);
    expect(canOperate({ ...bid, status: 'CLOSED' }, 'approve', { ...line, lineStatus: 'PENDING' })).toBe(false);
    expect(canOperate({ ...bid, status: undefined }, 'assign', line)).toBe(false);
  });
});
