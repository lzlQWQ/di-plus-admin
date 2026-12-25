/* * localStorage 相关操作 * * @author lzl * @date 2026-08-19 */ export const localSave = (key: string, value: string) => {
  localStorage.setItem(key, value);
};
export const localRead = (key: string) => {
  return localStorage.getItem(key) || '';
};
export const localClear = () => {
  localStorage.clear();
};
export const localRemove = (key: string) => {
  localStorage.removeItem(key);
};
