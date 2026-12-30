import { describe, expect, it } from 'vitest';
import { captureList, captureScopeHeaders, captureWords, pageFor, readScopeHeaders, readWords, restoreList } from '../permission-position';

describe('角色授权页使用新目录恢复位置', () => {
  const catalog = [
    { id: '721', text: '库存管理 成品入库单' },
    { id: '722', text: '库存管理 材料结转' },
    { id: 'option.1', text: '本部门' },
  ];

  it('仅恢复仍在新目录里的词和表头条件，不保存任意文本或授权值', () => {
    const words = captureWords(catalog, '成品 本部门');
    expect(readWords(catalog, words)).toBe('成品 本部门');
    expect(JSON.stringify(words)).not.toMatch(/成品|本部门/);
    expect(readWords(catalog.slice(1), words)).toBe('');
    expect(captureWords(catalog, '成品 自由输入')).toEqual([]);
    const headers = captureScopeHeaders(catalog, {
      headerFilters: [
        { field: 'viewType', value: '本部门' }, { field: 'dataScopeTypeName', value: '成品' },
        { field: 'extra', value: '库存管理' }, { field: 'dataScopeTypeDesc', value: '自由输入' },
      ],
      headerSort: { field: 'dataScopeTypeDesc', asc: false },
    });
    expect(JSON.stringify(headers)).not.toMatch(/成品|本部门|自由输入|库存管理/);
    expect(readScopeHeaders(catalog.slice(1), headers)).toEqual({
      headerFilters: [{ field: 'viewType', value: '本部门' }],
      headerSort: { field: 'dataScopeTypeDesc', asc: false },
    });
  });

  it('按实际行位置换页，目录缩减后落在授权范围内', () => {
    expect(pageFor({ size: 5, page: 4 }, 17, 8)).toBe(2);
    expect(pageFor({ size: 5, page: 4 }, 10, -1)).toBe(2);
    expect(pageFor({ size: 5, page: 4 }, 0, -1)).toBe(1);
  });

  it('忽略只用于展示层级的跨页父目录', () => {
    const list = {
      scrollTop: 0,
      getBoundingClientRect: () => ({ top: 0, bottom: 150 }),
      querySelectorAll: () => ['1', '12'].map((menuKey, index) => ({
        dataset: { menuKey },
        getBoundingClientRect: () => ({ top: index * 36, bottom: index * 36 + 36 }),
      })),
    } as unknown as HTMLElement;
    expect(captureList(list, new Set(['12'])).row).toEqual({ key: '12', top: 36 });
    expect(captureList(list, new Set(['42'])).row).toBeUndefined();
  });

  it.each(['menuKey', 'rowKey'])('恢复 %s 对应行、工具栏和窄屏分页滚动，新目录没有该行则回到顶部', key => {
    const tools = { scrollTop: 36 };
    const footer = { scrollTop: 18 };
    const pane = {
      scrollTop: 4,
      querySelector: (name: string) => name === '.permission-tools' ? tools : name === '.role-footer' ? footer : undefined,
    };
    const row = { dataset: { [key]: '721' }, getBoundingClientRect: () => ({ top: 47, bottom: 68 }) };
    const entries = [row];
    const list = {
      scrollTop: 84, querySelectorAll: () => entries, closest: () => pane,
      getBoundingClientRect: () => ({ top: 50, bottom: 202 }),
    };
    const element = list as unknown as HTMLElement;
    const saved = captureList(element);
    expect(saved.row).toEqual({ key: '721', top: -3 });
    row.getBoundingClientRect = () => ({ top: 122, bottom: 143 });
    list.scrollTop = tools.scrollTop = footer.scrollTop = pane.scrollTop = 0;
    restoreList(element, saved);
    expect([list.scrollTop, tools.scrollTop, footer.scrollTop, pane.scrollTop]).toEqual([75, 36, 18, 4]);
    entries.length = 0;
    restoreList(element, saved);
    expect(list.scrollTop).toBe(0);
  });
});
