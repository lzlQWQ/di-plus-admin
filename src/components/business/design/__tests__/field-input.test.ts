import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { expect, it, vi } from 'vitest';
import FieldInput from '../field-input.vue';
import type { Field, Visible } from '../page-design';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/session-response', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ id: '711', permissionsReady: true, hasPermission: () => true, canViewField: () => true }),
}));
vi.mock('ant-design-vue', async () => {
  const { h } = await import('vue');
  const input = (props: Record<string, unknown>) => h('input', props);
  const select = (props: Record<string, unknown>) => {
    const raw = props.value;
    const values = Array.isArray(raw) ? raw.map(String) : raw === undefined || raw === null || raw === '' ? [] : [String(raw)];
    const optionLabels = ((props.options as { label?: unknown }[] | undefined) ?? []).map((o) => String(o.label ?? '')).join('|');
    return h('div', {
      class: props.class,
      placeholder: props.placeholder,
      disabled: props.disabled ? '' : undefined,
      'data-values': values.join(','),
      'data-option-labels': optionLabels,
    }, values.join('、'));
  };
  return { Input: input, InputNumber: input, DatePicker: input, Select: select };
});

async function render(kind: Field['kind'], disabled: boolean, filter = false, value?: string[], options: Visible['options'] = []) {
  const item: Visible = {
    field: { code: 'extra', name: '来源', kind, anchor: 'record', active: true, inList: true, searchable: true,
      dictionary: kind === 'SINGLE' || kind === 'MULTI' ? 'type' : undefined },
    options, create: true, edit: true,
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

it('人员范围变化后旧选择整格隐藏，允许重新选择，筛选可继续使用本人', async () => {
  const options = [{ id: '711', label: '甲', code: '甲' }];
  const mixed = ['711', '722'];
  for (const disabled of [true, false]) {
    const html = await render('USERS', disabled, false, mixed, options);
    expect(html).not.toMatch(/711|722/);
    expect(html).toContain(disabled ? 'placeholder="—"' : '人员范围已变化');
  }
  expect(await render('USER', true, false, ['722'], options)).not.toContain('722');
  expect(await render('USER', false, true, ['@me'], options)).toContain('@me');
  expect(await render('USERS', false, false, ['711'], options)).toContain('711');
  expect(mixed).toEqual(['711', '722']);
});

it.each(['USER', 'USERS'] as const)('%s 仅在本人有可见姓名时提供本人筛选，失权后保留其余候选', async (kind) => {
  const self = { id: '711', label: '同名', code: '' };
  const other = { ...self, id: '712' };
  const denied = await render(kind, false, true, ['@me'], [other, { ...self, label: ' ' }]);
  expect(denied).not.toMatch(/@me|本人/);
  expect(denied).toContain('data-option-labels="同名"');
  expect(denied).toContain('人员范围已变化');
  const restored = await render(kind, false, true, ['@me'], [other, self]);
  expect(restored).toContain('data-option-labels="本人|同名|同名"');
  expect(restored).toContain('data-values="@me"');
  expect(await render(kind, false, false, ['@me'], [self])).not.toMatch(/@me|本人/);
});

it('人员候选标签只含姓名不拼编码，字典失效项仍保留原值并提示已失效', async () => {
  const person = await render('USERS', false, false, ['711'], [{ id: '711', label: '甲', code: 'EMP-711' }]);
  expect(person).toContain('data-option-labels="甲"');
  expect(person).not.toContain('EMP-711');
  const dict = await render('SINGLE', false, false, ['gone'], [{ id: 'ok', label: '启用项', code: 'CODE-OK' }]);
  expect(dict).toContain('已失效');
  expect(dict).toContain('gone');
  const dictOptions = await render('SINGLE', false, false, ['ok'], [{ id: 'ok', label: '启用项', code: 'CODE-OK' }]);
  expect(dictOptions).toContain('data-option-labels="启用项 · CODE-OK"');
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
