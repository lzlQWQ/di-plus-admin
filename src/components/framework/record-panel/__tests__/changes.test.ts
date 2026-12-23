import { describe, expect, it, vi } from 'vitest';
import { changedKeys, confirmChanges, snapshot } from '../changes';

const modal = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock('ant-design-vue', () => ({ Button: 'button', Modal: modal }));

describe('未保存变更', () => {
  it('捕获增加、删除、零值、布尔和嵌套变化，还原后取消标记', () => {
    const draft = { price: '0.00', enabled: false, notes: '原值', rows: [{ name: '绿' }] };
    const previous = snapshot(draft);
    draft.rows[0].name = '蓝';
    expect(changedKeys(previous, draft)).toEqual(['rows']);
    draft.rows[0].name = '绿';
    expect(changedKeys(previous, draft)).toEqual([]);
    expect(changedKeys(previous, { price: null, enabled: true, rows: draft.rows, extra: 0 })).toEqual(['price', 'enabled', 'notes', 'extra']);
  });
  it('清空回到初始状态不算修改，保留原来有值的清空、零、否和清空集合', () => {
    const previous = snapshot({ theme: null, rows: [{ code: 'A', name: '' }], unit: '原值' });
    expect(changedKeys(previous, { theme: '', rows: [{ code: 'A' }], unit: '原值', other: null })).toEqual([]);
    expect(changedKeys(previous, { rows: [{ code: 'A', name: null }], unit: '', qty: 0, flag: false, links: [] })).toEqual([
      'unit', 'qty', 'flag', 'links',
    ]);
  });
  it.each([
    ['stay', 1],
    ['discard', 0],
    ['save', 2],
  ] as const)('三选确认 %s', async (choice, index) => {
    modal.confirm.mockImplementationOnce(({ afterClose }) => ({ destroy: afterClose }));
    const response = confirmChanges(['款名'], true);
    const args = modal.confirm.mock.lastCall![0];
    expect(args.maskClosable).toBe(false);
    args.footer.children[index].props.onClick();
    expect(await response).toBe(choice);
  });
  it('无写权时不提供保存，关闭提示框默认继续留在原记录', async () => {
    const response = confirmChanges(['数量'], false);
    const args = modal.confirm.mock.lastCall![0];
    expect(args.footer.children[2]).toBeFalsy();
    args.afterClose();
    expect(await response).toBe('stay');
  });
});
