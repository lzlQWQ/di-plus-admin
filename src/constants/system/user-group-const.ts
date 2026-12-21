/*
 * 用户分组常量定义
 *
 * @author lzl
 * @date 2026-12-09
 */
import type { EnumDefinition } from '/@/types/enum';

/** 用户分组启用状态固定值。 */
export const USER_GROUP_STATUS = {
  DISABLED: 0,
  ENABLED: 1,
} as const;

/** 用户分组启用状态枚举（0 停用，1 启用）。 */
export const USER_GROUP_STATUS_ENUM = {
  ENABLED: { value: USER_GROUP_STATUS.ENABLED, desc: '启用', color: 'success' },
  DISABLED: { value: USER_GROUP_STATUS.DISABLED, desc: '停用', color: 'default' },
} satisfies EnumDefinition<number>;

export default {
  USER_GROUP_STATUS_ENUM,
};
