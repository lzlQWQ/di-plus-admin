/** 公共导入仅传递业务原始字段，校验结论由服务端重新计算。 */
export interface ExcelImportRowDTO<T> {
  rowNumber: number;
  data: T;
}
export interface ExcelValidVO<T> extends ExcelImportRowDTO<T> {
  valid: boolean;
  validationFailureReasons: string[];
  /** 最新一轮校验失败的字段，只有这些字段允许修改。 */
  invalidFields: string[];
}
export interface ExcelImportRequestDTO<T> {
  rows: ExcelImportRowDTO<T>[];
}
export interface ExcelImportResultVO<T> {
  status: 'VALIDATION_FAILED' | 'SUCCESS';
  totalCount: number;
  validCount: number;
  invalidCount: number;
  savedCount: number;
  rows: ExcelValidVO<T>[];
}
export interface ExcelImportColumn<T> {
  field: keyof T & string;
  title: string;
  width?: number;
  editor?: 'text' | 'slot';
}
export interface ExcelImportApi<T> {
  downloadTemplate(): void | Promise<unknown>;
  importExcel(file: File): Promise<ExcelImportResultVO<T>>;
  importRows(rows: ExcelImportRowDTO<T>[]): Promise<ExcelImportResultVO<T>>;
}
