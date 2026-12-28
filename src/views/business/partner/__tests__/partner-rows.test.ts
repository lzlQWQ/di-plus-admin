import { createRenderer, h, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { designKey, type Visible } from '/@/components/business/design/page-design';
import { writeCell, type DetailRow } from '/@/components/business/design/row-columns';
import { usePartnerRows } from '../partner-rows';

vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true }) }));

const renderer = createRenderer<object, object>({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  parentNode: () => null, nextSibling: () => null,
  patchProp() {}, insert() {}, remove() {}, setText() {}, setElementText() {},
});

describe('往来单位明细动态列', () => {
  it.each(['lines', 'payTypes', 'attachments'] as const)('%s 空表配置、混排增改、撤权与清空', (group) => {
    const field: Visible = {
      field: { anchor: 'rows.' + group, code: 'ext_1', name: '交付说明', kind: 'TEXT', active: true, searchable: true, inList: false },
      create: true, edit: false, options: [],
    };
    const rowFields = ref([field]);
    const rows = ref<DetailRow[]>([]);
    let extra!: ReturnType<typeof usePartnerRows>;
    const app = renderer.createApp({
      setup() {
        extra = usePartnerRows(group, { archiveId: '11' }, rows, () => true);
        return () => h('div');
      },
    });
    app.provide(designKey, { resource: group === 'lines' ? 'partnerFactory' : 'partnerSupplier', rowFields } as never);
    app.mount({});
    expect(extra.columns.value.map((item) => item.title)).toEqual(['交付说明']);
    const saved = [{ id: '45', rowExtensions: { ext_1: ['甲'] } }, { id: '44', rowExtensions: { ext_1: ['乙'] } }];
    extra.reset(saved);
    rows.value = [saved[1], {}, saved[0]];
    writeCell(rows.value, rowFields.value[0], ['新增'], group);
    expect(extra.patch(rows.value[0])).toBe(false);
    const insert = {};
    expect(extra.patch(rows.value[1], insert)).toBe(true);
    expect(insert).toEqual({ rowExtensions: { ext_1: ['新增'] } });
    rowFields.value[0].edit = true;
    writeCell([rows.value[2]], rowFields.value[0], [], group);
    const patch = {};
    expect(extra.patch(rows.value[2], patch)).toBe(true);
    expect(patch).toEqual({ rowExtensions: { ext_1: [] } });
    rowFields.value = [];
    expect(extra.patch(rows.value[2])).toBe(false);
    app.unmount();
  });
});
