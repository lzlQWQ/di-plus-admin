/**
 * 部门树精简选项与平铺展开单元测试。
 *
 * @author lzl
 * @date 2026-12-21
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import DepartmentTreeSelect from '../index.vue';
import { departmentApi, type DepartmentOptionVO, type DepartmentVO } from '/@/api/system/department-api';
import { getRequest } from '/@/lib/axios';
import { all, node, renderer, settle } from '/@/test-utils/renderer';

const axiosMocks = vi.hoisted(() => ({ getRequest: vi.fn() }));
vi.mock('/@/lib/axios', () => ({
  getRequest: axiosMocks.getRequest,
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((dispose) => dispose());
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.clearAllMocks();
});

const nestedOptionTree: DepartmentOptionVO[] = [
  {
    id: '90071992547409991',
    departmentName: '研发中心',
    children: [
      { id: '90071992547409993', departmentName: '前端组', children: [] },
      { id: '90071992547409995', departmentName: '后端组', children: [] },
    ],
  },
  {
    id: '90071992547409999',
    departmentName: '运营部',
    children: [],
  },
];

const manageTree: DepartmentVO[] = [
  {
    id: '90071992547409991',
    parentId: '0',
    departmentName: '研发中心',
    managerId: '100',
    managerName: '张三',
    children: [
      {
        id: '90071992547409993',
        parentId: '90071992547409991',
        departmentName: '前端组',
        children: [],
      },
    ],
  },
  {
    id: '90071992547409999',
    parentId: '0',
    departmentName: '运营部',
    children: [],
  },
];

async function mountSelect(props: Record<string, unknown> = {}) {
  const root = node('root');
  const app = renderer.createApp(DepartmentTreeSelect, props);
  app.component(
    'a-tree-select',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'treeData', 'multiple', 'disabled', 'loading'],
      setup:
        (componentProps, { attrs }) =>
        () =>
          h('a-tree-select', { ...attrs, ...componentProps }),
    })
  );
  const instance = app.mount(root) as unknown as { queryDepartmentTree: () => Promise<void> };
  cleanups.push(() => app.unmount());
  await settle();
  const treeSelect = all(root).find((item) => item.type === 'a-tree-select')!;
  return { root, instance, treeSelect };
}

describe('部门树精简选项与平铺展开', () => {
  it('指定 source="options" 时只请求精简树接口，保留嵌套、叶子空数组和超大字符串 ID，并支持单选与多选', async () => {
    const queryTreeSpy = vi.spyOn(departmentApi, 'queryTree');
    const queryTreeOptionsSpy = vi.spyOn(departmentApi, 'queryTreeOptions').mockResolvedValue({ data: nestedOptionTree });

    const updates: unknown[] = [];
    const changes: unknown[] = [];
    const { treeSelect } = await mountSelect({
      source: 'options',
      multiple: true,
      value: ['90071992547409993'],
      'onUpdate:value': (val: unknown) => updates.push(val),
      onChange: (val: unknown) => changes.push(val),
    });

    expect(queryTreeOptionsSpy).toHaveBeenCalledTimes(1);
    expect(queryTreeSpy).not.toHaveBeenCalled();
    expect(treeSelect.props.treeData).toEqual(nestedOptionTree);
    expect(treeSelect.props.treeData[0].children[0].children).toEqual([]);
    expect(treeSelect.props.treeData[0].children[0].id).toBe('90071992547409993');

    treeSelect.props.onChange(['90071992547409993', '90071992547409999']);
    await settle();
    expect(updates).toEqual([['90071992547409993', '90071992547409999']]);
    expect(changes).toEqual([['90071992547409993', '90071992547409999']]);
  });

  it('未指定 source 的原调用继续请求管理树并保留排除子树逻辑', async () => {
    const queryTreeSpy = vi.spyOn(departmentApi, 'queryTree').mockResolvedValue({ data: manageTree });
    const queryTreeOptionsSpy = vi.spyOn(departmentApi, 'queryTreeOptions');

    const { treeSelect, instance } = await mountSelect({ excludeId: '90071992547409991' });

    expect(queryTreeSpy).toHaveBeenCalledTimes(1);
    expect(queryTreeOptionsSpy).not.toHaveBeenCalled();
    expect(treeSelect.props.treeData[0].disabled).toBe(true);
    expect(treeSelect.props.treeData[0].children[0].disabled).toBe(true);
    expect(treeSelect.props.treeData[1].disabled).toBe(false);

    await instance.queryDepartmentTree();
    expect(queryTreeSpy).toHaveBeenCalledTimes(2);
    expect(queryTreeOptionsSpy).not.toHaveBeenCalled();
  });

  it('departmentApi.queryOptions 展开精简树为平铺选项，保留顺序、叶子空数组、关键词筛选与超大字符串 ID', async () => {
    axiosMocks.getRequest.mockResolvedValue({ code: 0, ok: true, data: nestedOptionTree });

    const allOptions = await departmentApi.queryOptions();
    expect(getRequest).toHaveBeenCalledWith('/admin/department/options', undefined);
    expect(allOptions.data).toEqual([
      { value: '90071992547409991', label: '研发中心' },
      { value: '90071992547409993', label: '前端组' },
      { value: '90071992547409995', label: '后端组' },
      { value: '90071992547409999', label: '运营部' },
    ]);

    const filtered = await departmentApi.queryOptions({ keywords: '前端' });
    expect(getRequest).toHaveBeenLastCalledWith('/admin/department/options', { keywords: '前端' });
    expect(filtered.data).toEqual([{ value: '90071992547409993', label: '前端组' }]);
  });
});
