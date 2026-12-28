import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TABLE_ID_CONST } from '../table-id-const';

// 个人列偏好按表格编号持久化，主表、选单和历史明细各自保留独立编号。
const tables = {
  BASIC_WAREHOUSE: 31301,
  BASIC_LOCATION: 31302,
  FABRIC_REQUISITION: 30033,
  ACCESSORY_REQUISITION: 30034,
  ORDER_TASK: 31000,
  ORDER_TASK_APPROVAL: 31001,
  FINISHED_INSPECTION: 31010,
  COOPERATION_MATERIAL_BOM_PICKER: 31030,
  COOPERATION_MATERIAL_PROGRESS: 31031,
  MATERIAL_PRICING: 31040,
  MATERIAL_PRICING_HISTORY: 31041,
  STOCK_WARNING_PURCHASE: 31050,
  QUALITY_PLAN: 31060,
  QUALITY_BASELINE: 31061,
  SUPPLY_FABRIC_QUALITY_STATS: 31070,
  SUPPLY_ACCESSORY_QUALITY_STATS: 31071,
  AUTOMATION: 31210,
  MATERIAL_OVERAGE_FABRIC_PICKER: 31220,
  MATERIAL_OVERAGE_ACCESSORY_PICKER: 31221,
  COOPERATION_PROCESSING_PICK: 31290,
  MPS_COST_LINES: 31291,
  SKU_CUSTOMER_PRICE_PICKER: 31292,
  SKU_TIER_PRICE_PICKER: 31293,
} satisfies Partial<typeof TABLE_ID_CONST.BUSINESS>;

it('所有业务表格与其他模块之间均不共用列偏好编号', () => {
  const ids = Object.values(TABLE_ID_CONST).flatMap((group) => Object.values(group));
  for (const id of Object.values(TABLE_ID_CONST.BUSINESS)) {
    expect(ids.filter((candidate) => candidate === id)).toEqual([id]);
  }
});

it.each(Object.entries({ ...tables, ...TABLE_ID_CONST.ARCHIVE_USAGE }))('业务表格 %s 的列偏好编号保持独立', (name, id) => {
  const entries = Object.values(TABLE_ID_CONST).flatMap((group) => Object.entries(group));
  expect(entries.filter(([, tableId]) => tableId === id)).toEqual([[name, id]]);
});

it.each([
  ['system/user-group/components/group-member-list.vue', 'SYSTEM', 'USER_GROUP_MEMBER', 31170],
  ['system/role/components/role-user-list/index.vue', 'SYSTEM', 'ROLE_USER', 31171],
  ['support/dict/components/dict-data-list.vue', 'SUPPORT', 'DICT_DATA', 31172],
  ['support/code-generator/list.vue', 'SUPPORT', 'CODE_GENERATOR', 31173],
  ['support/login-fail/list.vue', 'SUPPORT', 'LOGIN_FAIL', 31174],
  ['support/file/list.vue', 'SUPPORT', 'FILE', 31175],
  ['support/change-log/list.vue', 'SUPPORT', 'CHANGE_LOG', 31176],
] as const)('%s 使用本表的列偏好编号', (path, group, key, tableId) => {
  const page = readFileSync(new URL('../../../views/' + path, import.meta.url), 'utf8');
  expect(page).toContain(`:table-id="TABLE_ID_CONST.${group}.${key}"`);
  expect(Object.entries(TABLE_ID_CONST[group])).toContainEqual([key, tableId]);
  const ids = Object.values(TABLE_ID_CONST).flatMap((section) => Object.values(section));
  expect(ids.filter((id) => id === tableId)).toHaveLength(1);
});
