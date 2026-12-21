import type { ExcelImportRowDTO, ExcelValidVO } from './types';

/** 编辑权限只使用服务端本轮结论，修改值不会提前解除或重新锁定字段。 */
export function canEditImportCell<T>(row: ExcelValidVO<T>, field: keyof T): boolean {
  return !row.valid && row.invalidFields.includes(field as string);
}

/** 用稳定的 Excel 行号定位，保留未显示的正确行和其他分页的修改。 */
export function updateImportCell<T>(rows: ExcelValidVO<T>[], rowNumber: number, field: keyof T, value: string): ExcelValidVO<T>[] {
  return rows.map((row) => (row.rowNumber === rowNumber && canEditImportCell(row, field) ? { ...row, data: { ...row.data, [field]: value } } : row));
}

/** 重传仅包含原始数据和行号，不携带上一轮校验结论。 */
export function buildImportRows<T>(rows: ExcelValidVO<T>[]): ExcelImportRowDTO<T>[] {
  return rows.map(({ rowNumber, data }) => ({ rowNumber, data: { ...data } }));
}
