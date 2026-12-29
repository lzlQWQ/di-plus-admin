import { describe, expect, it } from 'vitest';
import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';
import {
  allowInput,
  changes,
  checkInput,
  codeIssue,
  directoryTree,
  fields,
  filterPartners,
  inspectAllowed,
  validChoices,
} from '/@/constants/business/srm/directory/directory-const';

const fabric: DirectoryVO = {
  id: '9223372036854775801',
  version: 2,
  mainName: '面料',
  firstName: '针织',
  name: '网纱',
  enabled: true,
  partnerCount: 2,
};
const accessory: DirectoryVO = { ...fabric, id: '2', mainName: '辅料' };
const factory: DirectoryVO = { ...fabric, id: '3', mainName: '加工厂', firstName: '绣花', name: '平绣' };
const items = [fabric, accessory, factory];
const all = { canViewField: () => true, canEditField: () => true, hasPermission: () => true };

describe('供货分类', () => {
  it('固定父链按完整路径分组，异父同名不合并，选择只落到末级', () => {
    const { nodes, parents } = directoryTree(items, true);
    expect(nodes.map((n) => n.title)).toEqual(['原料厂', '加工厂']);
    const first = nodes[0].children!.map((node) => node.children![0]);
    expect(first.map((node) => parents.get(node.key))).toEqual([
      { mainName: '面料', firstName: '针织' },
      { mainName: '辅料', firstName: '针织' },
    ]);
    expect(first.map((node) => node.children![0].key)).toEqual([fabric.id, accessory.id]);
    expect(parents.has(fabric.id)).toBe(false);
    expect(nodes[0]).toMatchObject({ selectable: false });
    expect(nodes[1].children![0].children![0].key).toBe(factory.id);
  });
  it('停用、缺状态、缺路径、自身及已选项不能新增选择', () => {
    const data = [
      ...items,
      { ...fabric, id: '4', enabled: false },
      { ...fabric, id: '5', enabled: undefined },
      { ...fabric, id: '6', name: undefined },
    ];
    expect(validChoices(data, { mainName: '面料', excludeIds: [fabric.id] })).toEqual([]);
    expect(validChoices(data, { mainName: '面料', firstName: '针织', includeDisabled: true }).map((r) => r.id)).toEqual([fabric.id, '4']);
  });
  it('末级新建沿用上级路径，不继承原编码，停用分类在树和历史筛选中都有标记', () => {
    for (const picker of [true, false]) {
      const { nodes, paths } = directoryTree([{ ...fabric, code: 'A-1', enabled: false }, accessory], picker);
      expect(paths.get(fabric.id)).toEqual({ mainName: '面料', firstName: '针织' });
      expect(paths.get(accessory.id)).toEqual({ mainName: '辅料', firstName: '针织' });
      expect(nodes[0].children![0].children![0].children![0].title).toContain('（已停用）');
      expect(nodes[0].children![1].children![0].children![0].title).not.toContain('已停用');
    }
  });
  it('旧码保持原文，禁止首尾空白、特殊字符和超长码', () => {
    expect(codeIssue('0'.repeat(60))).toBe('');
    expect(codeIssue('')).toBe('');
    for (const code of [' 001', '001 ', '0/1', '*', '?', '~', '0'.repeat(61)]) expect(codeIssue(code)).toBeTruthy();
  });
  it('仅传可写差异，保留显式清空及首选节点顺序', () => {
    expect(
      changes(
        { ...fabric, remark: '', aliases: [], materialCategoryIds: ['2', '1'] },
        { ...fabric, remark: '旧', aliases: ['旧名'], materialCategoryIds: ['1', '2'] },
        (key) => key !== 'remark'
      )
    ).toEqual({ aliases: [], materialCategoryIds: ['2', '1'] });
    expect(changes({ ...fabric, aliases: [] }, fabric, () => true)).toEqual({});
  });
  it('新增和修改分权，映射须有来源权', () => {
    const user = {
      ...all,
      canEditField: (resource: string) => resource === 'srmDirectoryCreate',
      hasPermission: (p: string) => p !== 'product:craft:query',
    };
    expect(allowInput(user, 'name', true)).toBe(true);
    expect(allowInput(user, 'name', false)).toBe(false);
    expect(allowInput(user, 'craftIds', true)).toBe(false);
    expect(allowInput({ ...user, canViewField: () => false }, 'name', true)).toBe(false);
  });
  it('预检按权限列解析，编码和长 ID 精度不变，错误定位到行', () => {
    const line = '001\t面料\t针织\t网纱\t3\t细网、软网\t' + fabric.id;
    expect(checkInput(line, fields)[0]).toMatchObject({ code: '001', importance: 3, aliases: ['细网', '软网'], materialCategoryIds: [fabric.id] });
    expect(() => checkInput(line + '\r\n ' + line, fields)).toThrow('第 2 行');
    expect(() => checkInput(Array(201).fill(line).join('\n'), fields)).toThrow('200');
    expect(() => checkInput(line, fields.slice(0, 5))).toThrow('授权');
  });
  it('四类名单按有效档案键去重，不从缺失字段推断可选', () => {
    const data = [
      { archiveId: '1', cooperationState: 'FORMAL', selectable: true },
      { archiveId: '2', cooperationState: 'PAUSED' },
      { archiveId: '3', cooperationState: 'ELIMINATED' },
    ];
    expect(filterPartners([...data, data[0]], 'partnerCount')).toHaveLength(3);
    expect(filterPartners(data, 'selectableCount')).toEqual([data[0]]);
    expect(filterPartners(data, 'pausedCount')).toEqual([data[1]]);
    expect(filterPartners(data, 'eliminatedCount')).toEqual([data[2]]);
  });
  it('下钻检查实际档案身份和统计授权，撤权后不能继续读取', () => {
    const supplier = { ...all, hasPermission: (p: string) => p !== 'partner:factory:query' };
    expect(inspectAllowed(supplier, fabric, 'partnerCount')).toBe(true);
    expect(inspectAllowed(supplier, factory, 'partnerCount')).toBe(false);
    expect(inspectAllowed({ ...all, canViewField: (_r: string, key: string) => key !== 'exited' }, fabric, 'partnerCount')).toBe(false);
    expect(inspectAllowed({ ...all, canViewField: (_r: string, key: string) => key !== 'pausedCount' }, fabric, 'partnerCount')).toBe(false);
    expect(inspectAllowed(all, { ...fabric, partnerCount: undefined }, 'partnerCount')).toBe(false);
  });
});
