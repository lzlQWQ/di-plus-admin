import { describe, expect, it } from 'vitest';
import { inspectionLines, linesIssue, replaceable } from '/@/api/business/supply/quality-lines';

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
