import { describe, expect, it } from 'vitest';
import { buildImportRows, canEditImportCell, updateImportCell } from '../state';
import type { ExcelValidVO } from '../types';

type ImportData = Record<'name' | 'submitDate', string>;

function sampleRows(): ExcelValidVO<ImportData>[] {
  return [
    { rowNumber: 2, data: { name: '  张三  ', submitDate: '2026-10-01' }, valid: true, invalidFields: [], validationFailureReasons: [] },
    {
      rowNumber: 21,
      data: { name: '  李四  ', submitDate: '原始日期' },
      valid: false,
      invalidFields: ['submitDate'],
      validationFailureReasons: ['日期格式错误'],
    },
  ];
}

describe('公共 Excel 导入状态', () => {
  it('只有校验失败行的指定字段可以编辑', () => {
    const rows = sampleRows();
    expect(canEditImportCell(rows[0], 'submitDate')).toBe(false);
    expect(canEditImportCell(rows[1], 'submitDate')).toBe(true);
    expect(canEditImportCell(rows[1], 'name')).toBe(false);
    expect(updateImportCell(rows, 2, 'submitDate', '2026-10-02')).toEqual(rows);
    expect(updateImportCell(rows, 21, 'name', '改名')).toEqual(rows);
  });

  it('按物理行号修正，保留其他页原文和本轮校验结论', () => {
    const rows = sampleRows();
    const corrected = updateImportCell(rows, 21, 'submitDate', '2026-10-02');
    expect(rows[1].data.submitDate).toBe('原始日期');
    expect(corrected[0]).toEqual(rows[0]);
    expect(corrected[1]).toEqual({ ...rows[1], data: { name: '  李四  ', submitDate: '2026-10-02' } });
    expect(canEditImportCell(corrected[1], 'submitDate')).toBe(true);
  });

  it('全量重传正确行和修正行，仅携带行号及原始字段', () => {
    const rows = sampleRows();
    const corrected = updateImportCell(rows, 21, 'submitDate', '2026-10-02');
    const payload = buildImportRows(corrected);
    expect(payload).toEqual([
      { rowNumber: 2, data: rows[0].data },
      { rowNumber: 21, data: { name: '  李四  ', submitDate: '2026-10-02' } },
    ]);
    expect(Object.keys(payload[1])).toEqual(['rowNumber', 'data']);
    expect(payload[1].data).not.toBe(corrected[1].data);
  });
});
