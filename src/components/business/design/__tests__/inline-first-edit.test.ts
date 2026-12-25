import { computed, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { changedValues, type Values, type Visible } from '../page-design';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({}));
vi.mock('/@/lib/session-response', () => ({}));

it('没有存值的旧档案首次填写动态字段也会立即变脏，恢复空白后不提交', () => {
  const fields: Visible[] = [
    {
      field: { code: 'ext_test', name: '备注', kind: 'TEXT', anchor: 'record', active: true, searchable: true, inList: true },
      create: false,
      edit: true,
      options: [],
    },
  ];
  const values = ref<Values>({});
  const patch = computed(() => changedValues(fields, values.value, {}, false));
  expect(patch.value).toEqual({});
  values.value.ext_test = ['0'];
  expect(patch.value).toEqual({ ext_test: ['0'] });
  values.value.ext_test = [];
  expect(patch.value).toEqual({});
});
