/* * 菜单类型 * * @author lzl * @date 2026-08-19 */ import { EnumDefinition } from '/@/types/enum';
import { ROOT_ID } from '/@/types/id';
export const MENU_TYPE_ENUM: EnumDefinition<number> = {
  CATALOG: { value: 1, desc: '目录' },
  MENU: { value: 2, desc: '菜单' },
  POINTS: { value: 3, desc: '功能点' },
};
/** * 权限类型 */ export const MENU_PERMS_TYPE_ENUM: EnumDefinition<number> = { SA_TOKEN: { value: 1, desc: 'Sa-Token模式' } };
/** * 默认的顶级菜单 ID */ export const MENU_DEFAULT_PARENT_ID = ROOT_ID;
export default { MENU_TYPE_ENUM, MENU_PERMS_TYPE_ENUM };
