import { describe, expect, it, vi } from 'vitest';
import { createBidFileReader } from '/@/api/business/srm/bid/bid-api';
import {
  bidAccess,
  canOperate,
  createPayload,
  estimate,
  lowestAward,
  unitPrice,
  needsReason,
  validateDemand,
  validateQuote,
  pickFields,
  type BidLine,
  type BidVO,
  type QuoteEntry,
  type Quote,
} from '/@/api/business/srm/bid/bid-model';

const getRequest = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest, postRequest: vi.fn() }));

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

describe('询价图稿和报价凭证预览', () => {
  const proof = { id: '930101234567890124', fileName: '报价.pdf' };
  const artwork = { id: '930101234567890125', fileName: '绣花图稿.png' };

  it('旧通用附件和未保存图稿沿用原预览方式，不请求单据接口', () => {
    const reader = createBidFileReader(id);
    expect(createBidFileReader()(artwork)).toBeUndefined();
    expect(reader({ fileName: '缺少文件标识' })).toBeUndefined();
    expect(reader({ ...artwork, fileUrl: '/legacy.png' })).toBeUndefined();
    expect(reader({ ...proof, fileKey: 'private/common/proof.pdf' })).toBeUndefined();
  });

  it('每次预览都按询价和附件的原始主键读取，拒绝后不再尝试其他地址', async () => {
    const reader = createBidFileReader(id);
    const blob = new Blob(['image'], { type: 'image/png' });
    getRequest.mockResolvedValueOnce({ data: blob }).mockRejectedValueOnce(new Error('无权读取'));
    expect(reader(artwork)).toBe(reader(proof));
    await expect(reader(artwork)?.(artwork)).resolves.toBe(blob);
    expect(getRequest).toHaveBeenLastCalledWith(`/admin/srm/bid/${id}/files/${artwork.id}`, undefined, { responseType: 'blob' });
    await expect(reader(proof)?.(proof)).rejects.toThrow('无权读取');
    expect(getRequest).toHaveBeenLastCalledWith(`/admin/srm/bid/${id}/files/${proof.id}`, undefined, { responseType: 'blob' });
    expect(getRequest).toHaveBeenCalledTimes(2);
  });
});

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
  it('仅全部当前报价可比且所选总价最低时直达，历史版不干扰新轮', () => {
    const best = { ...quote, delta: '0.00' };
    const tie = { ...best, id: '4' };
    const costlier = { ...best, id: '5', delta: '0.01' };
    const other = { ...quote, id: '6', difference: '币种不同' };
    expect(lowestAward(line, best, [best, tie, costlier])).toBe(true);
    expect(lowestAward(line, tie, [best, tie, costlier])).toBe(false);
    expect(lowestAward(line, costlier, [best, costlier])).toBe(false);
    expect(lowestAward(line, best, [best, other])).toBe(false);
    expect(lowestAward(line, best, [best, { ...other, current: false }])).toBe(true);
  });
  it('拟中标、原中标与最低价并列展示，同一版本不重复，撤权后隐藏比较', () => {
    const denied = new Set<string>();
    const { comparison } = bidAccess({
      permissionsReady: true,
      hasPermission: (key: string) => !denied.has(key),
      canViewField: (_: string, key: string) => !denied.has(key),
      canEditField: () => true,
    });
    const prior = { ...quote, id: '4' };
    const proposal = { ...quote, id: '5' };
    expect(comparison(prior, proposal, quote).map((c) => c.quote.id)).toEqual(['4', '5', '3']);
    expect(comparison(undefined, quote, quote)).toEqual([{ title: '拟中标报价 · 最低总价', quote }]);
    expect(comparison(prior, undefined, quote, true)).toEqual([{ title: '中标报价', quote: prior }]);
    denied.add('lowestQuoteId');
    expect(comparison(undefined, proposal, quote)).toEqual([{ title: '拟中标报价', quote: proposal }]);
    denied.add('srm:bid:compare');
    expect(comparison(prior, proposal, quote)).toEqual([]);
  });
  it('金属件按用量，开模费单列，绣花与压条按整行报价并折算采购单价', () => {
    expect(estimate(entry, 'METAL')).toBe('2000');
    expect(estimate({ ...entry, price: '2.30', moldFee: '0' }, 'METAL')).toBe('2300');
    expect(estimate({ ...entry, allocated: false }, 'METAL')).toBe('2000');
    expect(estimate(entry, 'EMBROIDERY')).toBe('2');
    expect(estimate(entry, 'TRIM')).toBe('2');
    expect(unitPrice(entry)).toBe('0.002');
    expect(unitPrice({ ...entry, quantity: '3' })).toBe('0.66666667');
  });
  it('税费单列，小数不转浮点，隐藏金额不反推', () => {
    expect(estimate({ ...entry, taxFee: '100' }, 'METAL')).toBe('2000');
    expect(estimate({ ...entry, price: '0.00000001', quantity: '0.00000001', taxIncluded: false, taxFee: '0.2' }, 'METAL')).toBe(
      '0.0000000000000001'
    );
    expect(estimate({ ...entry, taxFee: undefined }, 'METAL')).toBeUndefined();
  });
  it('代录缺项及非正金额按工艺使用当前表单标签，避免把整行报价误导为单价', () => {
    expect(validateQuote({ ...entry, price: null }, 'TRIM')).toBe('请填写整行报价');
    expect(validateQuote({ ...entry, price: '0' }, 'EMBROIDERY')).toBe('整行报价须大于零');
    expect(validateQuote({ ...entry, taxIncluded: undefined }, 'TRIM')).toBe('请填写报价含税');
    expect(validateQuote({ ...entry, price: '0' }, 'METAL')).toBe('单价须大于零');
    expect(validateQuote({ ...entry, quantity: '0' }, 'METAL')).toBe('单套用量须大于零');
    expect(validateQuote({ ...entry, quantity: '0' }, 'TRIM')).toBe('数量须大于零');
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
    expect(needsReason('award', line, { ...quote, id: '4', delta: '0.00000000' })).toBe(true);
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
