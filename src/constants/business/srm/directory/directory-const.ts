import type { DirectoryInput, DirectoryPartner, DirectoryQuery, DirectoryVO } from '/@/api/business/srm/directory/directory-model';
import type { Id } from '/@/types/id';
import type { useUserStore } from '/@/store/modules/system/user';
import { buildTree } from '/@/components/business/product/category-tree-select/tree';
import { draftValue } from '/@/components/framework/record-panel/draft-value';

export const mainNames = ['面料', '辅料', '加工厂'];
export const importanceOptions = [1, 2, 3].map((value) => ({ value, label: value }));
export const required = ['mainName', 'firstName', 'name', 'importance'];
export const inputLabels = {
  code: '二级编码',
  mainName: '主分类',
  firstName: '一级分类',
  name: '二级分类',
  importance: '重要性',
  aliases: '旧分类别名',
  materialCategoryIds: '物料节点',
  craftIds: '加工工艺',
  remark: '备注',
};
export type InputField = keyof typeof inputLabels;
export const fields = Object.keys(inputLabels) as InputField[];
export const countLabels = {
  partnerCount: '有效家数',
  selectableCount: '可选家数',
  pausedCount: '暂停家数',
  eliminatedCount: '淘汰家数',
};
export type CountKey = keyof typeof countLabels;
export const textLabels: Record<string, string> = { ...inputLabels, ...countLabels, enabled: '状态', createTime: '创建时间', updateTime: '更新时间' };
const widths: (readonly [string, number])[] = [
  ['name', 165],
  ['code', 145],
  ['mainName', 115],
  ['firstName', 145],
  ['enabled', 96],
  ['importance', 110],
  ...Object.keys(countLabels).map((key) => [key, 116] as const),
  ['aliases', 175],
  ['remark', 200],
  ['createTime', 180],
  ['updateTime', 180],
];
export const columns = widths.map(([dataIndex, width]) => ({
  dataIndex,
  title: textLabels[dataIndex],
  width,
  ellipsis: true,
  headerQuery: dataIndex in countLabels || dataIndex === 'aliases' ? 'resize' : undefined,
}));

export function codeIssue(code?: string) {
  if (!code) return '';
  if (code !== code.trim() || /[/*?~]/.test(code)) return '二级编码首尾不能留空，且不能包含 /、*、?、~';
  return code.length > 60 ? '二级编码最多 60 个字符' : '';
}

export function changes(draft: DirectoryInput, old: DirectoryInput | undefined, write: (key: InputField) => boolean) {
  const body: DirectoryInput = {};
  for (const key of fields) {
    if (!write(key)) continue;
    const value = draft[key];
    if (draftValue(value) === draftValue(old?.[key])) continue;
    if (Array.isArray(value) && !value.length && old?.[key] == null) continue;
    Reflect.set(body, key, value ?? (Array.isArray(old?.[key]) ? [] : ''));
  }
  return body;
}

type Access = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canViewField' | 'canEditField'>;
export function inspectAllowed(user: Access, row: DirectoryVO, key: CountKey) {
  const factory = row.mainName === '加工厂';
  return (
    row[key] != null &&
    !!row.mainName &&
    user.hasPermission('srm:directory:query') &&
    user.hasPermission('srm:directory:partners') &&
    user.hasPermission('srm:relation:query') &&
    user.hasPermission('srm:profile:query') &&
    ['exited', 'supplyType'].every((field) => user.canViewField('srmProfile', field)) &&
    user.hasPermission(factory ? 'partner:factory:query' : 'partner:supplier:query') &&
    [...Object.keys(countLabels), 'mainName', 'enabled'].every((field) => user.canViewField('srmDirectory', field)) &&
    ['archiveId', 'categoryId', 'enabled', 'cooperationState'].every((field) => user.canViewField('srmRelation', field)) &&
    ['code', 'name', 'status'].every((field) => user.canViewField(factory ? 'partnerFactory' : 'partnerSupplier', field))
  );
}

export function allowInput(user: Access, key: string, create: boolean) {
  return (
    user.canViewField('srmDirectory', key) &&
    user.canEditField(create ? 'srmDirectoryCreate' : 'srmDirectory', key) &&
    (key !== 'craftIds' || (user.hasPermission('product:craft:query') && user.canViewField('productCraft', 'name'))) &&
    (key !== 'materialCategoryIds' || (user.hasPermission('material:category:query') && user.canViewField('materialCategory', 'name')))
  );
}

export function filterPartners(rows: DirectoryPartner[], key: CountKey) {
  const filtered = rows.filter((row) => {
    switch (key) {
      case 'selectableCount':
        return row.selectable === true;
      case 'pausedCount':
        return row.cooperationState === 'PAUSED';
      case 'eliminatedCount':
        return row.cooperationState === 'ELIMINATED';
      case 'partnerCount':
        return true;
    }
  });
  return [...new Map(filtered.map((row) => [row.archiveId, row])).values()];
}

// 直接粘贴表格值，保持编码与长 ID 原文。预检请求没有写入能力。
export function checkInput(text: string, keys: InputField[]) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (!text.trim() || lines.length > 200) throw new Error('请粘贴 1 至 200 行分类');
  return lines.map((line, index) => {
    const cells = line.split('\t');
    const row: DirectoryInput = {};
    const reject = (detail: string) => new Error('第 ' + (index + 1) + ' 行，' + detail);
    if (cells.length > keys.length) throw reject('列数超过当前授权范围');
    for (const [i, key] of keys.entries()) {
      const value = cells[i];
      if (!value) continue;
      if (key === 'importance') {
        if (!/^[123]$/.test(value)) throw reject('重要性须为 1、2 或 3');
        row.importance = Number(value);
      } else if (key === 'aliases' || key === 'craftIds' || key === 'materialCategoryIds') {
        const values = value.split('、');
        if (key !== 'aliases' && values.some((id) => !/^[1-9]\d{0,18}$/.test(id))) throw reject('请填写有效的来源 ID');
        row[key] = values;
      } else row[key] = value;
    }
    for (const field of required) if (!Reflect.get(row, field)) throw reject('请填写' + textLabels[field]);
    const issue = codeIssue(row.code);
    if (issue) throw reject(issue);
    return row;
  });
}

export function directoryLabel(row: DirectoryVO) {
  return [row.mainName, row.firstName, row.name].filter(Boolean).join(' / ') + (row.code ? ' · ' + row.code : '');
}

// 虚拟父级只用于分组，键含完整路径。关联值永远只接受真实末级 ID。
export function directoryTree(rows: DirectoryVO[], picker = false) {
  const parents = new Map<Id, DirectoryQuery>();
  const paths = new Map<Id, DirectoryQuery>();
  const entries: { id: Id; name: string; version: number; parentId?: Id; selectable?: boolean }[] = [];
  function branch(names: string[], scope: DirectoryQuery, parentId?: Id) {
    const id = JSON.stringify(names);
    if (!parents.has(id)) {
      parents.set(id, scope);
      entries.push({ id, name: names[names.length - 1], parentId, version: 0, selectable: !picker });
    }
    return id;
  }
  for (const row of rows) {
    const { mainName, firstName, name } = row;
    if (!mainName || !firstName || !name) continue;
    const factory = mainName === '加工厂';
    const role = factory ? '加工厂' : '原料厂';
    const root = branch([role], { mainName: role });
    const main = factory ? root : branch([role, mainName], { mainName }, root);
    const parentId = branch([role, mainName, firstName], { mainName, firstName }, main);
    paths.set(row.id, { mainName, firstName });
    const title = picker ? directoryLabel(row) : name;
    entries.push({ id: row.id, version: row.version, parentId, name: row.enabled === false ? title + '（已停用）' : title });
  }
  return { nodes: buildTree(entries, (row) => row.name || '', true), parents, paths };
}

export function validChoices(
  rows: DirectoryVO[],
  options: { mainName?: string; firstName?: string; includeDisabled?: boolean; excludeIds?: readonly Id[] }
) {
  const excluded = new Set(options.excludeIds);
  return rows.filter(
    (row) =>
      row.mainName &&
      row.firstName &&
      row.name &&
      !excluded.has(row.id) &&
      (row.enabled === true || (options.includeDisabled && row.enabled === false)) &&
      (!options.mainName || (options.mainName === '原料厂' ? ['面料', '辅料'].includes(row.mainName) : row.mainName === options.mainName)) &&
      (!options.firstName || row.firstName === options.firstName)
  );
}
