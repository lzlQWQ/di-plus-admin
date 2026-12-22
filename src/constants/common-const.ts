/* * 通用常量 * * @author lzl * @date 2026-08-19 */ import { EnumDefinition } from '/@/types/enum';
// 树形下拉保留多级缩进和名称空间。数值宽度支持自动避让视口边缘及虚拟滚动。
export const TREE_SELECT_POPUP_WIDTH = 336;
export const PAGE_SIZE = 10;
export const PAGE_SIZE_OPTIONS = ['5', '10', '15', '20', '30', '40', '50', '75', '100', '150', '200', '300', '500']; //登录页面名字
export const PAGE_PATH_LOGIN = '/login'; //首页页面名字
export const HOME_PAGE_PATH = '/home'; //404页面名字
export const PAGE_PATH_404 = '/404';
export const showTableTotal = function (total: number | string) {
  return `共${total}条`;
};
export const FLAG_NUMBER_ENUM: EnumDefinition<number> = { TRUE: { value: 1, desc: '是' }, FALSE: { value: 0, desc: '否' } };
/** 通用启用状态：1 为启用，0 为禁用。 */
export const ENABLE_STATUS_ENUM: EnumDefinition<number> = {
  ENABLED: { value: 1, desc: '启用', color: 'success' },
  DISABLED: { value: 0, desc: '禁用', color: 'error' },
};
export const GENDER_ENUM: EnumDefinition<number> = {
  UNKNOWN: { value: 0, desc: '未知', color: 'orange' },
  MAN: { value: 1, desc: '男', color: 'blue' },
  WOMAN: { value: 2, desc: '女', color: 'magenta' },
};
export const USER_TYPE_ENUM: EnumDefinition<number> = { ADMIN_USER: { value: 1, desc: '管理端' }, USER: { value: 2, desc: '用户端' } };
export const DATA_TYPE_ENUM = { NORMAL: { value: 1, desc: '普通' }, ENCRYPT: { value: 10, desc: '加密' } };
