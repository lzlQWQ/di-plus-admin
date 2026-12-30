import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { baseParse, compile, NodeTypes, type TemplateChildNode } from '@vue/compiler-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { ref, shallowRef } from 'vue';
import { useRecordList } from '/@/components/framework/record-list';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';

vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));

const pages = [
  'account/components/login-log/index',
  'account/components/message/index',
  'account/components/operate-log/index',
  'department/list',
  'position/list',
  'role/components/role-list/index',
  'role/components/role-user-list/index',
  'user-group/components/group-member-list',
  'user-group/list',
  'user/components/user-list/index',
  'menu/list',
];

// 只挂载各页实际的详情按钮，保留原有禁用条件、点击处理和公共行选择实现。
function detailRender(page: string) {
  const source = readFileSync(fileURLToPath(new URL('../' + page + '.vue', import.meta.url)), 'utf8');
  const template = source.slice(source.indexOf('<template>'), source.lastIndexOf('</template>') + '</template>'.length);
  const found: string[] = [];
  function walk(nodes: TemplateChildNode[]) {
    for (const item of nodes) {
      if (item.type !== NodeTypes.ELEMENT) continue;
      if (item.tag === 'a-button' && item.children.some(node => node.type === NodeTypes.TEXT && node.content.trim() === '详情')) {
        found.push(item.loc.source);
      }
      walk(item.children);
    }
  }
  walk(baseParse(template).children);
  expect(found).toHaveLength(1);
  return new Function('Vue', compile(found[0], { mode: 'function', prefixIdentifiers: true }).code)(VueRuntime);
}

const first = { id: '90071992547409921' };
const second = { id: '90071992547409922' };
const third = { id: '90071992547409923' };
const event = { detail: 1 } as MouseEvent;
let unmount: () => void;
afterEach(() => unmount?.());

describe('系统列表工具栏与行操作', () => {
  it.each(pages)('%s 的详情使用唯一勾选或回退定位，双击始终按实际行', async (page) => {
    const root = node('root');
    const rows = shallowRef([first, second, third]);
    const open = vi.fn();
    let list!: ReturnType<typeof useRecordList<typeof first>>;
    const loading = ref(false);
    const app = renderer.createApp({
      setup() {
        list = useRecordList(() => rows.value, { open });
        return { list, loading, tableLoading: loading, dirty: false, busy: false };
      },
      render: detailRender(page),
    });
    app.component('a-button', container('button'));
    app.directive('privilege', () => {});
    app.mount(root);
    unmount = () => app.unmount();
    const detail = () => all(root).find(item => item.type === 'button')!.props;
    const check = async (...ids: string[]) => {
      list.table.rowSelection.onChange(ids);
      await settle();
    };
    expect(detail().disabled).toBe(true);
    await check(second.id);
    expect(detail().disabled).toBe(false);
    await detail().onClick();
    expect(open).toHaveBeenLastCalledWith(second);
    list.customRow(first).onClick(event);
    await settle();
    expect(list.current).toBe(first);
    await detail().onClick();
    expect(open).toHaveBeenLastCalledWith(second);
    await check(first.id, second.id);
    expect(detail().disabled).toBe(true);
    await detail().onClick();
    expect(open).toHaveBeenCalledTimes(2);
    list.customRow(third).onDblclick(event);
    await settle();
    expect(open).toHaveBeenLastCalledWith(third);
    expect(list.selected).toEqual([first, second]);
    await check();
    await detail().onClick();
    expect(open).toHaveBeenLastCalledWith(third);
    await check(second.id);
    loading.value = true;
    await settle();
    expect(detail().disabled).toBe(true);
    rows.value = [{ ...first }, { ...second }];
    loading.value = false;
    await settle();
    expect(list.selected).toEqual([]);
    expect(detail().disabled).toBe(true);
  });
});
