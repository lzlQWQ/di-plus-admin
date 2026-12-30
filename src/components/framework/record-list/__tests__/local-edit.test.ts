import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, shallowRef } from 'vue';
import Input from 'ant-design-vue/lib/vc-input/Input';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { RecordTableHandle } from '../index';
import RecordTable from '../record-table.vue';

vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

type Line = { id: string; lineRemark: string; ext?: string[]; children?: Line[] };
let unmount: () => void;
afterEach(() => { unmount?.(); vi.unstubAllGlobals(); });

function mount(data: Line[] = [{ id: 'a', lineRemark: 'DEMO-EX-1' }, { id: 'b', lineRemark: 'DEMO-EX-2' }]) {
  const root = node('root');
  const source = ref(data);
  const query = ref<object>();
  const page = ref<{ current: number; pageSize: number }>();
  const table = shallowRef<RecordTableHandle>();
  const extra = vi.fn((line: Line) => line.ext?.join('、'));
  const unrelated = vi.fn();
  const columns = shallowRef([
    { dataIndex: 'lineRemark', title: '说明' },
    { dataIndex: 'ext', title: '自定义', headerQuery: 'resize', headerValue: extra },
    { dataIndex: 'other', title: '其他字段', headerValue: unrelated },
  ]);
  const click = vi.fn();
  const focus = vi.fn();
  const customRow = () => ({ onClick: click, onFocusin: focus });
  const app = renderer.createApp({
    render: () => h(RecordTable, { ref: table, columns: columns.value, dataSource: source.value,
      query: query.value, localPage: page.value, customRow: () => ({}), 'custom-row': customRow, rowKey: 'id' }),
  });
  app.component('a-button', container('button'));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('table', attrs, [
      ...(attrs.columns as object[]).flatMap(column => slots.headerCell?.({ column }) ?? []),
      ...(attrs.dataSource as Line[]).map((line, index) => h('tr', {
        key: line.id, ...((attrs.customRow as (row: Line, index: number) => object)(line, index)),
      }, [h(Input, { value: line.lineRemark, onChange: (event: Event) => { line.lineRemark = (event.target as HTMLInputElement).value; } })])),
    ]),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  const elements = (type: string) => all(root).filter(item => item.type === type);
  const header = (index = 0) => elements('header')[index].props;
  const rows = () => elements('table')[0].props.dataSource as Line[];
  const start = (index = 0) => {
    const tr = elements('tr')[index];
    const input = Object.assign(elements('input')[index], {
      isConnected: true,
      matches: (selector: string) => selector.startsWith('input'),
      closest: (selector: string) => selector === 'tr[data-row-key]' ? tr : null,
    });
    tr.props.onFocusinCapture({ target: input, currentTarget: tr });
    const leave = (relatedTarget?: unknown) => tr.props.onFocusoutCapture({ relatedTarget, currentTarget: tr });
    return { tr, input, leave };
  };
  const filter = async (text: string, index = 0) => { header(index).onFilter(text); await settle(); };
  return { header, source, start, rows, filter, table, query, page, extra, unrelated, columns, elements, click, focus };
}

describe('表头查排中的行内编辑', () => {
  it('明细说明筛选 DEMO-EX-1 后连续退格，Ant 输入框一直挂载，失焦后才筛除', async () => {
    const { filter, rows, start, source, elements, click, focus } = mount();
    await filter('DEMO-EX-1');
    const { input, tr, leave } = start();
    expect(tr.props.onClick).toBe(click);
    expect(tr.props.onFocusin).toBe(focus);
    for (const value of ['DEMO-EX-', 'DEMO-EX', '新的说明']) {
      Object.assign(input, { value });
      input.props.onInput({ type: 'input', target: input });
      await settle();
      expect(source.value[0].lineRemark).toBe(value);
      expect(rows()[0]).toBe(source.value[0]);
      expect(elements('input')[0]).toBe(input);
    }
    leave();
    await settle();
    expect(rows()).toHaveLength(0);
    expect(source.value).toHaveLength(2);
  });

  it('动态列读取嵌套显示值，排序和过滤只冻结正在录入的行，离开按最新值重排', async () => {
    const { start, source, header, filter, rows, unrelated } = mount([
      { id: 'a', lineRemark: '甲', ext: ['面料'] }, { id: 'b', lineRemark: '乙', ext: ['面料'] },
    ]);
    await filter('面料', 1);
    header().onSort();
    await settle();
    const { leave } = start();
    source.value[0].ext![0] = '辅料';
    source.value[0].lineRemark = '末';
    source.value[1].ext![0] = '辅料';
    await settle();
    expect(rows().map(line => line.id)).toEqual(['a']);
    expect(unrelated).not.toHaveBeenCalled();
    leave();
    await settle();
    expect(rows()).toHaveLength(0);
  });

  it('排序中同一行键盘换格保留位置，切到另一行才释放旧行', async () => {
    const { start, source, header, rows } = mount();
    header().onSort();
    await settle();
    const { input, leave } = start();
    source.value[0].lineRemark = 'Z';
    leave(input);
    await settle();
    expect(rows().map(line => line.id)).toEqual(['a', 'b']);
    start(1);
    await settle();
    expect(rows().map(line => line.id)).toEqual(['b', 'a']);
  });

  it('焦点移至本控件关联的下拉框时仍可编辑，离开下拉到无关弹窗才解除', async () => {
    const { start, source, filter, rows } = mount();
    await filter('EX-1');
    const { input, leave } = start();
    const options = {};
    Object.assign(input, { getAttribute: () => 'options-a', ownerDocument: { getElementById: () => options } });
    let blur!: (event: object) => void;
    const popup = {
      contains: (node: object) => node === options,
      addEventListener: (_name: string, listener: typeof blur) => { blur = listener; },
      removeEventListener: vi.fn(),
    };
    leave({ closest: () => popup });
    await settle();
    source.value[0].lineRemark = '换选完成';
    await settle();
    expect(rows()).toHaveLength(1);
    blur({ relatedTarget: { closest: () => ({ contains: () => false }) } });
    await settle();
    expect(popup.removeEventListener).toHaveBeenCalledWith('focusout', blur, true);
    expect(rows()).toHaveLength(0);
  });

  it('原位撤销编辑权导致输入框卸载且没有触发失焦时也释放旧条件', async () => {
    const { start, source, rows, filter } = mount();
    await filter('EX-1');
    let changed!: () => void;
    const disconnect = vi.fn();
    vi.stubGlobal('MutationObserver', class {
      constructor(notify: () => void) { changed = notify; }
      observe() {}
      disconnect = disconnect;
    });
    const { input } = start();
    source.value[0].lineRemark = '已变更';
    await settle();
    expect(rows()).toHaveLength(1);
    input.isConnected = false;
    changed();
    await settle();
    expect(rows()).toHaveLength(0);
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('撤掉可查询的动态列后清除旧筛选，新增条件使用当前值', async () => {
    const { columns, filter, start, source, table, rows } = mount([{ id: 'a', lineRemark: '甲', ext: ['公开'] }]);
    await filter('公开', 1);
    start();
    source.value[0].ext![0] = '隐藏';
    const previous = columns.value;
    columns.value = previous.slice(0, 1);
    await settle();
    expect(table.value?.hasQuery).toBe(false);
    columns.value = previous;
    await settle();
    await filter('公开', 1);
    expect(rows()).toHaveLength(0);
  });

  it('引用默认只能调宽。完整授权集合可在本地筛选，不能排序、写入服务端查询或从撤权前的回调恢复', async () => {
    const { columns, header, rows, filter, query, table, source, start } = mount([
      { id: 'a', lineRemark: '甲', ext: ['已授权'] }, { id: 'b', lineRemark: '乙', ext: [] },
    ]);
    const base = columns.value[1];
    const restricted = { ...base, reference: true };
    const allowed = { ...restricted, localFilter: true };
    columns.value = [restricted];
    await settle();
    expect(header().resizeOnly).toBe(true);
    const denied = header().onFilter;
    await filter('已授权');
    expect(rows()).toHaveLength(2);
    columns.value = [allowed];
    await settle();
    expect(header()).toMatchObject({ resizeOnly: false, filterOnly: true });
    denied('已授权');
    header().onSort();
    await settle();
    expect(table.value?.hasQuery).toBe(false);
    await filter('已授权');
    expect(rows().map(row => row.id)).toEqual(['a']);
    start();
    source.value[0].ext = [];
    await settle();
    expect(rows()).toHaveLength(0);
    source.value[0].ext = ['已授权'];
    await settle();
    const stale = header().onFilter;
    columns.value = [restricted];
    await settle();
    stale('已授权');
    await settle();
    expect(rows()).toHaveLength(2);
    expect(table.value?.hasQuery).toBe(false);
    columns.value = [allowed, { dataIndex: 'lineRemark', title: '说明' }];
    await settle();
    await filter('已授权');
    const previous = header().onFilter;
    const previousNote = header(1).onFilter;
    query.value = { pageNum: 1, headerFilters: [{ field: 'lineRemark', value: '原条件' }] };
    await settle();
    expect(header().resizeOnly).toBe(true);
    previous('已授权');
    previousNote('旧的本地筛选');
    header().onSort();
    await filter('已授权');
    expect(query.value).toEqual({ pageNum: 1, headerFilters: [{ field: 'lineRemark', value: '原条件' }] });
    query.value = undefined;
    await settle();
    expect(table.value?.hasQuery).toBe(false);
    expect(rows()).toHaveLength(2);
  });

  it('清除条件后失效；改筛选、换单同键、翻页和服务端模式均不继承旧快照', async () => {
    const { start, source, rows, filter, table, page, query, elements } = mount();
    await filter('EX-1');
    start();
    source.value[0].lineRemark = '11';
    table.value!.reset();
    await settle();
    expect(rows()).toHaveLength(2);
    await filter('11');
    start();
    source.value[0] = { id: 'a', lineRemark: '12' };
    await settle();
    expect(rows()).toHaveLength(0);
    page.value = { current: 1, pageSize: 1 };
    await filter('1');
    start();
    source.value[0].lineRemark = '甲';
    page.value.current = 2;
    await settle();
    page.value.current = 1;
    await settle();
    expect(rows()).toHaveLength(0);
    query.value = { headerFilters: [{ field: 'lineRemark', value: '不存在' }] };
    await settle();
    expect(rows()).toHaveLength(1);
    expect(elements('tr')[0].props.onFocusinCapture).toBeUndefined();
  });

  it('树状父行副本按原始对象追溯，不污染原 children', async () => {
    const { start, rows, source, filter } = mount([{ id: 'a', lineRemark: '甲', children: [{ id: 'b', lineRemark: '乙' }] }]);
    await filter('甲');
    const { leave } = start();
    expect(rows()[0]).not.toBe(source.value[0]);
    source.value[0].lineRemark = '丙';
    await settle();
    expect(rows()[0].lineRemark).toBe('丙');
    leave();
    await settle();
    expect(rows()).toHaveLength(0);
    expect(source.value[0].children).toHaveLength(1);
  });
});
