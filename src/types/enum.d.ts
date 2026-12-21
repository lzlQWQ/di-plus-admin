/* * @author lzl * @date 2026-08-19 */ export interface EnumRegistry<T> {
  [key: string]: EnumDefinition<T>;
}
export interface EnumDefinition<T> {
  [key: string]: EnumItem<T>;
}
export interface EnumItem<T = string | number | boolean> {
  value: T;
  desc: string;
  /** 标签颜色，沿用 Ant Design Vue Tag 的颜色取值。 */
  color?: string;
}
export interface EnumPlugin {
  getDescByValue(constantName: string, value: string | number | boolean | undefined): string;
  getValueDescList<T = string | number | boolean>(constantName: string): EnumItem<T>[];
  getValueDesc(constantName: string): { [key: string]: string };
}
