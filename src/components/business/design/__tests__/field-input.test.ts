import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { expect, it, vi } from 'vitest';
import FieldInput from '../field-input.vue';
import type { Field, Visible } from '../page-design';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/session-response', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({}));
vi.mock('ant-design-vue', async () => {
  const { h } = await import('vue');
  const input = (props: Record<string, unknown>) => h('input', props);
  return { Input: input, InputNumber: input, DatePicker: input, Select: input };
});

async function render(kind: Field['kind'], disabled: boolean, filter = false, value?: string[]) {
  const item: Visible = {
    field: { code: 'extra', name: '来源', kind, anchor: 'record', active: true, inList: true, searchable: true,
      dictionary: kind === 'SINGLE' || kind === 'MULTI' ? 'type' : undefined },
    options: [], create: true, edit: true,
  };
  return renderToString(createSSRApp({ render: () => h(FieldInput, { item, disabled, filter, value }) }));
}

it.each(['SINGLE', 'MULTI', 'USER', 'USERS', 'TEXT', 'NUMBER', 'DATE'] as const)('只读的 %s 空值不提示输入', async (kind) => {
  const html = await render(kind, true);
  expect(html).toContain('placeholder="—"');
  expect(html).toContain('disabled');
  expect(html).toContain('field-readonly');
  expect(await render(kind, true, true)).not.toContain('field-readonly');
  expect(await render(kind, false)).not.toContain('field-readonly');
  expect(await render(kind, false)).not.toContain('placeholder="—"');
});

it('数值零和普通文字照常显示，筛选框仍说明筛选条件', async () => {
  expect(await render('TEXT', true, false, ['蓝色'])).toContain('field-readonly');
  expect(await render('NUMBER', true, false, ['0'])).toContain('value="0"');
  expect(await render('TEXT', true, false, ['蓝色'])).toContain('value="蓝色"');
  expect(await render('TEXT', true, true)).toContain('placeholder="包含文字"');
  expect(await render('USER', true, true)).toContain('placeholder="全部"');
  expect(await render('TEXT', false)).toContain('placeholder="请输入"');
  expect(await render('NUMBER', false)).toContain('placeholder="请输入数值"');
  expect(await render('USERS', false)).toContain('placeholder="请选择或搜索"');
});
