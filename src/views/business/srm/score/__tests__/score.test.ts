import { describe, expect, it } from 'vitest';
import { contribution, scoreDraftItems, scoreError, validScore, type Score, type ScoreItem } from '/@/api/business/srm/score/score-model';

describe('分类评分申请', () => {
  it('初始值只读且本次评分留空，复评沿用已核实分值但不复制旧证据或明细键', () => {
    const data: Score = {
      id: '11',
      relationId: '10',
      version: 3,
      devManual: false,
      supplyManual: true,
      items: [
        { center: 'DEV', code: 'ypjq', score: '6.0', id: '101', reason: '初始化' },
        { center: 'SUPPLY', code: 'zl', score: '0.0', id: '102', reason: '旧说明', rowExtensions: { control: ['原始值'] } },
        { center: 'SUPPLY', code: 'jq', score: null },
      ],
    };
    const dev = scoreDraftItems(data, 'DEV'),
      supply = scoreDraftItems(data, 'SUPPLY');
    expect(dev).toHaveLength(1);
    expect(dev[0]).toMatchObject({ oldScore: '6.0', score: undefined });
    expect(supply).toHaveLength(2);
    expect(supply[0]).toMatchObject({ oldScore: '0.0', score: '0' });
    expect(supply[0].id).toBeUndefined();
    expect(supply[0].reason).toBeUndefined();
    expect(supply[0].rowExtensions).toBeUndefined();
    expect(supply[1].score).toBeUndefined();
  });
  it('允许零分和一位小数，拒绝越界、多位小数及科学计数法', () => {
    for (const value of ['0', '0.0', '9.9', '10', '10.0']) expect(validScore(value)).toBe(true);
    for (const value of ['10.1', '-1', '1e1', '6.00', '123', '6.', '']) expect(validScore(value)).toBe(false);
  });
  it('开发必填，供应链可留空，已评清空按改分校验，未改分可直接送审', () => {
    expect(scoreError({ center: 'DEV' }, false)).toBeTruthy();
    expect(scoreError({ center: 'SUPPLY' }, false)).toBeUndefined();
    expect(scoreError({ center: 'SUPPLY', required: true }, false)).toBeTruthy();
    expect(scoreError({ center: 'SUPPLY', score: null, oldScore: '0' }, true)).toContain('原因');
    expect(scoreError({ center: 'DEV', score: '7.0', oldScore: '7' }, true)).toBeUndefined();
    expect(scoreError({ center: 'DEV', score: '0', oldScore: '7', reason: '   ' }, true)).toContain('原因');
    expect(scoreError({ center: 'DEV', score: '0', oldScore: '7', reason: '核验不通过' }, true)).toBeUndefined();
  });
  it('贡献按已验证项归一，排除另一中心，零分计入权重', () => {
    const rows: ScoreItem[] = [
      { center: 'SUPPLY', score: '8', weight: '33' },
      { center: 'SUPPLY', score: '7', weight: '27' },
      { center: 'SUPPLY', weight: '15' },
      { center: 'DEV', score: '10', weight: '100' },
    ];
    expect(rows.map((item) => contribution(item, rows))).toEqual(['4.4', '3.15', '—', '10']);
    rows[2].score = '0';
    expect(contribution(rows[0], rows)).toBe('3.52');
    expect(contribution(rows[2], rows)).toBe('0');
    rows[0].score = '10.5';
    expect(contribution(rows[1], rows)).toBe('—');
  });
});
