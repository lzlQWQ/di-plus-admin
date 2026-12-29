/*
 * 往来单位收款账户枚举常量（由 T7 统一注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-23
 */

/** 收款账户性质枚举，与后端 PartnerAccountEnum 保持一致：1 私账、2 公账 */
export const PARTNER_ACCOUNT_TYPE_ENUM = {
  PRIVATE: {
    value: 1,
    desc: '私账',
    color: 'blue',
  },
  PUBLIC: {
    value: 2,
    desc: '公账',
    color: 'green',
  },
} as const;

/** 收款账户启停状态枚举：0 停用、1 启用 */
export const PARTNER_ACCOUNT_STATUS_ENUM = {
  DISABLED: {
    value: 0,
    desc: '停用',
    color: 'default',
  },
  ENABLED: {
    value: 1,
    desc: '启用',
    color: 'success',
  },
} as const;

/** 收款账户外部同步标志枚举：0 本地维护、1 外部同步 */
export const PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM = {
  LOCAL: {
    value: 0,
    desc: '本地维护',
    color: 'default',
  },
  EXTERNAL: {
    value: 1,
    desc: '外部同步',
    color: 'warning',
  },
} as const;

/** 账户性质下拉静态选项（兼容枚举注册前后独立测试与渲染） */
export const PARTNER_ACCOUNT_TYPE_OPTIONS = [
  { value: PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.value, desc: PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.desc },
  { value: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value, desc: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.desc },
];

/** 账户状态下拉静态选项（兼容枚举注册前后独立测试与渲染） */
export const PARTNER_ACCOUNT_STATUS_OPTIONS = [
  { value: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value, desc: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.desc },
  { value: PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.value, desc: PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.desc },
];

/** 与账户票种及档案准入票种保持一致。 */
export const PARTNER_ACCOUNT_INVOICE_ENUM = {
  SPECIAL: { value: 'SPECIAL', desc: '专票' },
  NORMAL: { value: 'NORMAL', desc: '普票' },
  NONE: { value: 'NONE', desc: '无' },
} as const;

export default {
  PARTNER_ACCOUNT_INVOICE_ENUM,
  PARTNER_ACCOUNT_TYPE_ENUM,
  PARTNER_ACCOUNT_STATUS_ENUM,
  PARTNER_ACCOUNT_EXTERNAL_SYNC_ENUM,
};
