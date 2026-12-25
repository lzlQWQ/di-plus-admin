import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import { node, renderer } from '/@/test-utils/renderer';
import { useMatrixFields } from '../matrix-fields';
import type { Visible } from '../page-design';

const read = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: read }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ permissionsReady: false }) }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));

const item: Visible = {
  field: { code: 'ext_1', name: '损耗', anchor: 'record', required: true, kind: 'NUMBER', inList: true, searchable: true, active: true },
  options: [],
  create: true,
  edit: true,
};

describe.each(['materialControl', 'productSizePart'] as const)('%s 矩阵动态字段', (module) => {
  function setup() {
    let matrix!: ReturnType<typeof useMatrixFields>;
    const app = renderer.createApp({
      setup() {
        matrix = useMatrixFields(module, () => true);
        matrix.design.fields.value = [item];
        return () => h('div');
      },
    });
    app.mount(node('root'));
    return { matrix, unmount: () => app.unmount() };
  }

  it('现有行增量写入与清空、新行必填、撤销和锁定行不串值', () => {
    const { matrix, unmount } = setup();
    const current = { rowKey: '1', id: '1', version: 1 };
    const locked = { rowKey: '2', id: '2', version: 1 };
    const added = { rowKey: 'draft-1' };
    matrix.reset(new Map([
      ['1', { ...current, editable: true, extensions: { ext_1: ['5'] } }],
      ['2', { ...locked, editable: false }],
    ]));
    matrix.change(current, item, []);
    expect(matrix.missing(current)).toBe('损耗');
    expect(matrix.patch(current)).toEqual({ ext_1: [] });
    expect(matrix.missing(added)).toBe('损耗');
    matrix.change(added, item, ['0']);
    expect(matrix.missing(added)).toBeUndefined();
    expect(matrix.patch(added)).toEqual({ ext_1: ['0'] });
    matrix.change(locked, item, ['7']);
    expect(matrix.patch(locked)).toBeUndefined();
    matrix.reset();
    expect(matrix.patch(current)).toBeUndefined();
    expect(matrix.values(current)).toEqual({ ext_1: ['5'] });
    unmount();
  });

  it('按主键分批查询，筛选不能放宽范围，版本不一致拒绝回填', async () => {
    const { matrix, unmount } = setup();
    const rows = Array.from({ length: 151 }, (_, i) => ({ id: String(i + 1), version: 1 }));
    read.mockResolvedValueOnce({ data: { rows: [rows[0]] } }).mockResolvedValueOnce({ data: { rows: [] } });
    const filter = '{"ext_1":["1"]}';
    expect([...(await matrix.read(rows, filter)).keys()]).toEqual(['1']);
    expect(read).toHaveBeenLastCalledWith('/admin/pageFields/' + module + '/page', { ids: '151', size: 1, extensionFilter: filter });
    read.mockResolvedValueOnce({ data: { rows: [{ ...rows[0], version: 2 }] } });
    await expect(matrix.read(rows.slice(0, 1))).rejects.toThrow('记录已变更');
    unmount();
  });
});
