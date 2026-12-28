import { describe, expect, it } from 'vitest';
import { addPieces, hasPendingPieces, matchReturn, returnBatch, returnDrafts, visibleLoanLines } from '../return-batch';

describe('归还来源复核', () => {
  const line = { id: '1', color: '蓝', size: 'S', quantity: '2' };

  it('只保留有效原行身份，归还动态列不复用借出值或上一次登记', () => {
    const source = { ...line, id: '9223372036854775800', rowExtensions: { ext_12: ['借出'] } };
    const [first] = returnDrafts([source, { quantity: '0' }]);
    expect(first.lineId).toEqual(source.id);
    expect(first.id).toBeUndefined();
    expect(first.rowExtensions).toBeUndefined();
    first.rowExtensions = { ext_13: ['完好'] };
    expect(source.rowExtensions).toEqual({ ext_12: ['借出'] });
    expect(returnDrafts([source])[0].rowExtensions).toBeUndefined();
    expect(returnDrafts([{ quantity: '2' }])).toHaveLength(0);
  });

  it('整单归还和分次归还共用已授权的借单详情', () => {
    expect(visibleLoanLines({ sourceId: '9', lines: [line] })).toBe(true);
    expect(visibleLoanLines({ lines: [line] })).toBe(false);
    expect(visibleLoanLines({ sourceId: '9', lines: [] })).toBe(false);
  });

  it.each(['color', 'size', 'quantity'])('任一行被裁去 %s 时禁用归还', (key) => {
    expect(visibleLoanLines({ sourceId: '9', lines: [line, { ...line, id: '2', [key]: undefined }] })).toBe(false);
  });
});

describe('样衣逐件借还', () => {
  const piece = { pieceCode: '0001-a', color: '藏青', size: 'S' };
  const id = '990000000000000009';
  const loan = { ...piece, id, remainingQuantity: '1' };
  const returned = { ...loan, remainingQuantity: '0' };
  const prior = { id: '2', quantity: '9', remainingQuantity: '2', lineRemark: '旧行' };
  const scans = new Map([[id, piece.pieceCode]]);

  it('保留历史明细与扩展列，移除新建空白行，每件一行，禁止带入接口多余属性', () => {
    const extra = { rowExtensions: { remark: ['自定义'] } };
    const source = { ...piece, id: '9', quantity: '3', internal: true };
    const lines = addPieces([{}, prior, extra], [source]).lines;
    expect(lines).toEqual([prior, extra, { ...piece, quantity: '1' }]);
    expect(lines?.[0]).toBe(prior);
  });
  it('拒绝同一批和跨批的重码，单次失败不写入此前的行', () => {
    expect(addPieces([], [piece, piece]).error).toBeTruthy();
    const rows = [{ ...piece, quantity: '1' }];
    expect(addPieces(rows, [{ ...piece, pieceCode: '0001-b' }, piece]).error).toBeTruthy();
    expect(rows).toHaveLength(1);
  });
  it('借用上限按新旧行合计，未选和来源信息不完整不能带入', () => {
    expect(addPieces([], []).error).toBeTruthy();
    expect(addPieces([], [{ ...piece, color: '' }]).error).toBeTruthy();
    expect(addPieces(Array(499).fill(prior), [piece]).lines).toHaveLength(500);
    expect(addPieces(Array(500).fill(prior), [piece]).error).toBeTruthy();
  });
  it('仅待还逐件借单限制整单归还，数量行及还清的逐件行不受限', () => {
    expect(hasPendingPieces([prior, loan])).toBe(true);
    expect(hasPendingPieces([prior, returned])).toBe(false);
  });
  it('混合借单剩余数量不可见时不在前端拦截整单归还，仍禁止盲扫和按数量代还逐件行', () => {
    const hidden = [piece, { ...prior, remainingQuantity: undefined }];
    expect(hasPendingPieces(hidden)).toBe(false);
    expect(hasPendingPieces([{ ...loan, remainingQuantity: null }, prior])).toBe(false);
    expect(hasPendingPieces([{ ...loan, remainingQuantity: undefined }, prior, loan])).toBe(true);
    expect(matchReturn([{ ...piece, id }], new Map(), piece.pieceCode).error).toBeTruthy();
    expect(returnBatch([{ ...piece, id }], { [id]: '1' }).error).toBeTruthy();
  });
  it('匹配原行，逐件和按数量借用可混合归还，保留字符串主键、扫码值与顺序', () => {
    expect(matchReturn([loan, prior], new Map(), ' 0001-a ')).toEqual({ lineId: id, code: piece.pieceCode });
    expect(returnBatch([loan, prior], { '2': '2' }, scans)).toEqual({
      total: '3',
      lines: [
        { lineId: id, pieceCode: piece.pieceCode, quantity: '1' },
        { lineId: '2', quantity: '2' },
      ],
    });
    expect(returnBatch([loan, prior], { '2': '2' }).lines).toEqual([{ lineId: '2', quantity: '2' }]);
  });
  it.each(['', '0001-A', '1-a', '1b'])('拒绝空码、大小写不同、前导零缺失与其他借单错误码 %s', (code) => {
    expect(matchReturn([loan], new Map(), code).error).toBeTruthy();
  });
  it('拒绝已归还、重复扫描、来源不唯一及缺少主键', () => {
    expect(matchReturn([returned], new Map(), piece.pieceCode).error).toBeTruthy();
    expect(matchReturn([loan], scans, piece.pieceCode).error).toBeTruthy();
    expect(matchReturn([loan, loan], new Map(), piece.pieceCode).error).toBeTruthy();
    expect(matchReturn([piece], new Map(), piece.pieceCode).error).toBeTruthy();
  });
  it('不允许以数量跳过扫码。原行被移除、码变更、余额变更时拦截旧扫描结果', () => {
    expect(returnBatch([loan], { [id]: '1' }).error).toBeTruthy();
    expect(returnBatch([], {}, scans).error).toBeTruthy();
    expect(returnBatch([{ ...loan, pieceCode: '0001-b' }], {}, scans).error).toBeTruthy();
    expect(returnBatch([returned], {}, scans).error).toBeTruthy();
  });
});

describe('样衣分次归还', () => {
  const id = '990000000000000001';
  const rows = [
    { id, remainingQuantity: '9007199254740993' },
    { id: '2', remainingQuantity: '3' },
    { id: '3', remainingQuantity: '0' },
  ];

  it('忽略空行，按原行主键发送并精确汇总', () => {
    expect(returnBatch(rows, { [id]: '9007199254740993', '2': ' 1 ', '3': '' })).toEqual({
      lines: [
        { lineId: id, quantity: '9007199254740993' },
        { lineId: '2', quantity: '1' },
      ],
      total: '9007199254740994',
    });
  });

  it.each(['0', '-1', '1.0', '1e2', '10', '9999999999999999999'])('拒绝异常或超量件数 %s', (quantity) => {
    expect(returnBatch(rows, { [id]: '1', '2': quantity }).error).toBeTruthy();
  });

  it('已还清不能再次登记，空表不提交', () => {
    expect(returnBatch(rows, { '3': '1' }).error).toBeTruthy();
    expect(returnBatch(rows, {}).lines).toHaveLength(0);
  });
});
