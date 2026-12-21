/** 服务端统一响应。 */
export interface ResponseModel<T> {
  code: number;
  level?: string;
  msg?: string;
  ok: boolean;
  data: T;
  dataType: 1 | 10;
}
