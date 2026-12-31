import { describe, expect, it } from 'vitest';
import { convertedRoll, exceedsTolerance, generateRolls, inspectionLines, linesIssue, measuredVerdict, replaceable, testVerdict } from '/@/api/business/supply/quality-lines';

const roll = { rollNo: 'A', rollQuantity: '99999999999998.9999999999', rollRejected: '0.0000000001' };
const second = { rollNo: 'B', rollQuantity: '0.0000000002', rollRejected: '0' };
const flaw = { flawName: '断纱', flawRollNo: 'A', flawQuantity: '1', flawPoints: '0', flawImages: '9007199254740993002' };
const draft = {
  inspectionType: 'SAMPLE',
  quantity: '99999999999999.9',
  sampleQuantity: '99999999999999.0000000001',
  rejected: roll.rollRejected,
  rolls: JSON.stringify([roll, second]),
  flaws: JSON.stringify([flaw]),
  defectImages: '9007199254740993002,9007199254740993003',
};
const all = () => true;
const check = (changes: Partial<typeof draft>) => linesIssue('FabricQuality', { ...draft, ...changes }, all);

describe('逐卷检验与疵点明细', () => {
  it('按可见实测值独立重算，不用保存结论填补缺测或覆盖不合格项', () => {
    const row = { testResult: '合格', testMin: '2', testValue: '1.99' };
    expect(testVerdict(row)).toBe('合格');
    expect(measuredVerdict(row)).toBe('不合格');
    expect(measuredVerdict({ ...row, testValue: '' })).toBeUndefined();
    expect(measuredVerdict({ ...row, testValue: '2' })).toBe('合格');
    expect(measuredVerdict({ testResult: '合格', levelValues: 'A,B', levelAccepted: 'A', levelActual: 'B' })).toBe('不合格');
    expect(row.testResult).toBe('合格');
  });
  it('选用行沿用原项目名权限，必须有版本，来源撤权后的占位不可整组覆盖', () => {
    const linked = { id:'6', criterionId:'9007199254740993341', criterionVersion:'0', testName:'牢度', testMin:'1', testValue:'1' };
    const canWrite = (line: object) => replaceable('FabricQuality','tests', JSON.stringify([line]), all, all);
    expect(canWrite(linked)).toBe(true);
    expect(canWrite({ ...linked, criterionVersion: undefined })).toBe(false);
    expect(canWrite({})).toBe(false);
    expect(replaceable('FabricQuality','tests', JSON.stringify([linked]), all, key => key !== 'testName')).toBe(false);
  });
  it('双向录入按四位小数换算，只有计算侧可四舍五入', () => {
    const item = { rollQuantity: '20', supplierMeasured: '6.6667', rollRate: '3', inputUnit: 'MATERIAL', rateMode: '0' };
    expect(convertedRoll(item)).toEqual({ key: 'supplierMeasured', value: '6.6667' });
    expect(convertedRoll({ ...item, inputUnit: 'SUPPLIER' })).toEqual({ key: 'rollQuantity', value: '20.0001' });
    expect(convertedRoll({ ...item, rateMode: '1' })).toEqual({ key: 'supplierMeasured', value: '60' });
    expect(convertedRoll({ ...item, inputUnit: 'SUPPLIER', rateMode: '1', supplierMeasured: '60' }))
      .toEqual({ key: 'rollQuantity', value: '20' });
    expect(convertedRoll({ ...item, rollRate: '0' })).toBeUndefined();
  });
  it('级别与数值项目互斥，实测和合格级别均取自本项目的值域', () => {
    const item = { testName: '色牢度', levelValues: 'A,B，C', levelAccepted: 'A, B', levelActual: 'B' };
    expect(testVerdict(item)).toBe('合格');
    expect(testVerdict({ ...item, levelActual: 'C' })).toBe('不合格');
    const changes: Record<string, string>[] = [{ testMin: '1' }, { levelValues: 'A,B,B' }, { levelActual: 'D' }, { levelAccepted: 'A,D' }];
    for (const change of changes) {
      const invalid = { ...item, ...change };
      expect(testVerdict(invalid)).toBeUndefined();
      expect(linesIssue('AccessoryQuality', { tests: JSON.stringify([invalid]) }, all)?.key).toBe('tests');
    }
  });
  it('卷匹生成采用实抽量，最后一卷吸收尾差，指定送货卷号不能拆卷', () => {
    const sample = { ...draft, sampleQuantity: '1' };
    expect(generateRolls(sample, 'A-', '3').rows).toEqual([
      { rollNo: 'A-001', rollQuantity: '0.3333333333', rollRejected: '0' },
      { rollNo: 'A-002', rollQuantity: '0.3333333333', rollRejected: '0' },
      { rollNo: 'A-003', rollQuantity: '0.3333333334', rollRejected: '0' },
    ]);
    expect(generateRolls(sample, 'A-', '2', 'R6').rows).toBeUndefined();
    expect(generateRolls(sample, 'A-', '1', 'R6').rows?.[0].rollNo).toBe('R6');
    expect(generateRolls(sample, 'A-', '201').rows).toBeUndefined();
    expect(generateRolls({ ...sample, sampleQuantity: '0.0000000001' }, 'A-', '2').rows).toBeUndefined();
  });
  it('旧卷和疵点可补录，重复、非法或数值型行键只能查看', () => {
    for (const group of ['rolls', 'flaws'] as const) {
      const line = group === 'rolls' ? roll : flaw;
      const canEdit = (...rows: object[]) => replaceable('FabricQuality', group, JSON.stringify(rows), all, all);
      const keyed = { ...line, id: '9007199254740993991', rowExtensions: { grade: ['B'] } };
      expect(canEdit(line)).toBe(true);
      expect(canEdit(keyed)).toBe(true);
      expect(canEdit(keyed, keyed)).toBe(false);
      expect(canEdit({ ...line, id: '-2' })).toBe(false);
      expect(canEdit({ ...line, id: 2 })).toBe(false);
    }
    expect(replaceable('AccessoryQuality', 'rolls', '[]', all, all)).toBe(false);
  });

  it('卷量精确到小数第十位，按抽检实检量核对', () => {
    expect(check({})).toBeUndefined();
    expect(check({ sampleQuantity: '99999999999999.0000000002' })?.key).toBe('rolls');
    expect(check({ inspectionType: 'FULL' })?.key).toBe('rolls');
    expect(check({ rejected: '0' })?.key).toBe('rolls');
  });
  it('拒绝重复卷号、负数、单卷超量及免检带明细', () => {
    for (const patch of [{ rollNo: ' A ' }, { rollQuantity: '-1' }, { rollRejected: '1' }]) {
      expect(check({ rolls: JSON.stringify([roll, { ...second, ...patch }]) })?.key).toBe('rolls');
    }
    expect(check({ inspectionType: 'EXEMPT' })?.key).toBe('rolls');
    expect(check({ inspectionType: 'EXEMPT', rolls: '[]' })?.key).toBe('flaws');
  });
  it('缺陷必须关联原卷及本单图片，扣分可不填', () => {
    for (const patch of [{ flawPoints: '5' }, { flawQuantity: '0' }, { flawRollNo: 'C' }, { flawImages: '9007199254740993001' }]) {
      expect(check({ flaws: JSON.stringify([{ ...flaw, ...patch }]) })?.key).toBe('flaws');
    }
    expect(check({ flaws: JSON.stringify([{ ...flaw, flawPoints: undefined }]) })).toBeUndefined();
    expect(check({ defectImages: '' })?.key).toBe('flaws');
  });
  it('保护异常历史值和只读非空列，权限不足时不以空数组覆盖', () => {
    expect(inspectionLines('not-json')).toBeUndefined();
    expect(replaceable('FabricQuality', 'rolls', 'not-json', all, all)).toBe(false);
    expect(replaceable('FabricQuality', 'flaws', draft.flaws, all, (key) => key !== 'flawPoints')).toBe(false);
    expect(replaceable('FabricQuality', 'flaws', draft.flaws, (key) => key !== 'flawPosition', all)).toBe(false);
    expect(replaceable('FabricQuality', 'flaws', undefined, all, (key) => key !== 'flawPoints')).toBe(true);
  });
});

describe('面料色差与面辅料理化项目', () => {
  const lab = { testName: '缩水率', testUnit: '%', testMin: '-3', testMax: '0', testValue: '-3' };
  const tests = JSON.stringify([{ id: '9007199254740993987', ...lab, testResult: '合格' }]);
  it('色差值零也要求缸号，色差提示按原始十位小数比较', () => {
    const rolls = (fields: Record<string, string | undefined>) => JSON.stringify([{ ...roll, ...fields }, second]);
    expect(check({ rolls: rolls({ dyeLot: 'S01', shade: '红', deltaE: '0' }) })).toBeUndefined();
    for (const fields of [{ shade: '红' }, { deltaE: '0' }, { dyeLot: 'S01', deltaE: '-1' }]) {
      expect(check({ rolls: rolls(fields) })?.key).toBe('rolls');
    }
    expect(exceedsTolerance('1.0000000001', '1')).toBe(true);
    expect(exceedsTolerance('1.0000000000', '1')).toBe(false);
    expect(exceedsTolerance('1.0000000001')).toBe(false);
  });
  it('理化判定含边界，数值允许负值，缺项、重复项目、上下限颠倒和免检禁止提交', () => {
    expect(testVerdict(lab)).toBe('合格');
    expect(testVerdict({ ...lab, testValue: '0' })).toBe('合格');
    expect(testVerdict({ ...lab, testValue: '-3.0000000001' })).toBe('不合格');
    expect(testVerdict({ ...lab, testMin: '', testValue: '-4' })).toBe('合格');
    expect(testVerdict({ ...lab, testMin: '', testMax: '' })).toBeUndefined();
    expect(linesIssue('AccessoryQuality', { tests }, all)).toBeUndefined();
    expect(linesIssue('FabricQuality', { tests, inspectionType: 'EXEMPT' }, all)?.key).toBe('tests');
    for (const rows of [[lab, { ...lab, testName: ' 缩水率 ' }], [{ ...lab, testMin: '1' }], [{ ...lab, testValue: '' }],
      [{ ...lab, testUnit: 'x'.repeat(21) }], [{ ...lab, testMin: '', testMax: '' }], [{ ...lab, testValue: '0.00000000001' }]]) {
      expect(linesIssue('AccessoryQuality', { tests: JSON.stringify(rows) }, all)?.key).toBe('tests');
    }
  });
  it('只读判定不阻止修改，隐藏实测值或缺少上下限填写权时保留原始整组', () => {
    expect(replaceable('FabricQuality', 'tests', tests, all, key => key !== 'testResult')).toBe(true);
    expect(replaceable('FabricQuality', 'tests', JSON.stringify([lab]), all, all)).toBe(false);
    expect(replaceable('FabricQuality', 'tests', tests, key => key !== 'testValue', all)).toBe(false);
    expect(replaceable('AccessoryQuality', 'tests', undefined, all, key => !['testMin', 'testMax', 'levelActual'].includes(key))).toBe(false);
    expect(replaceable('AccessoryQuality', 'tests', undefined, all, key => ['testName','levelValues','levelAccepted','levelActual'].includes(key))).toBe(true);
    expect(replaceable('AccessoryQuality', 'tests', undefined, all, key => key !== 'testMax')).toBe(true);
  });
});
