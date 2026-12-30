import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import RecordTable from '../record-table.vue';

async function render(props: Record<string, unknown>, override?: string) {
  const app = createSSRApp({
    render: () => h(RecordTable, props, override ? { emptyText: () => override } : {}),
  });
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { slots }) => () => h('div', slots.emptyText?.() ?? '默认空态'),
  }));
  app.component('a-button', defineComponent({ render: () => null }));
  return renderToString(app);
}

describe('主列表空结果说明', () => {
  it.each([undefined, 123])('没有列设置权限仍显示内嵌操作，表格标识 %s', async (tableId) => {
    const app = createSSRApp({
      render: () => h(RecordTable, { tableId }, { action: () => h('button', '重置筛选') }),
    });
    app.component('a-table', defineComponent({ inheritAttrs: false, render: () => h('table') }));
    app.component('a-button', defineComponent({ render: () => null }));
    const html = await renderToString(app);
    expect(html).toContain('table-operate-block');
    expect(html).not.toContain('table-setting-block');
    expect(html.match(/重置筛选/g)).toHaveLength(1);
    expect(html).toContain('</table>');
  });
  it('仅在声明提示且查询结束时展示，并按纯文本渲染', async () => {
    const html = await render({ emptyHint: '核对<可用余额>' });
    expect(html).toContain('当前查询暂无记录');
    expect(html).toContain('核对&lt;可用余额&gt;');
    expect(await render({})).toContain('默认空态');
    expect(await render({ loading: true, emptyHint: '来源提示' })).not.toContain('来源提示');
  });
  it('优先保留业务已有的查询失败和选单提示', async () => {
    const html = await render({ emptyHint: '来源提示' }, '查询失败，请重试');
    expect(html).toContain('查询失败，请重试');
    expect(html).not.toContain('来源提示');
  });
  it('列头已筛选时优先提示调整条件', async () => {
    const query = { headerFilters: [{ field: 'name', value: '乙' }] };
    const html = await render({ emptyHint: '来源提示', query });
    expect(html).toContain('可调整表头筛选条件');
    expect(html).not.toContain('来源提示');
  });
});
