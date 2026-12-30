import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import { useRecordAction } from '../record-action';

const { confirm, destroy } = vi.hoisted(() => ({ confirm: vi.fn(), destroy: vi.fn() }));
vi.mock('ant-design-vue', () => ({ Modal: { confirm } }));

const first = { id: '90071992547409931', version: 0, name: 'A' };
const second = { id: '90071992547409932', version: 8, name: 'B' };
type Dialog = { onOk: () => Promise<unknown>; onCancel: () => void; afterClose: () => void };

beforeEach(() => {
  unbindTabSession();
  advanceSession();
  confirm.mockReset().mockReturnValue({ destroy });
  destroy.mockClear();
});

function setup() {
  const scope = effectScope();
  const targets = ref([{ ...second }]);
  const blocked = ref(false);
  const allowed = ref(true);
  const leave = vi.fn(async () => true);
  const onOk = vi.fn();
  const actions = scope.run(() => useRecordAction({ targets: () => targets.value, blocked: () => blocked.value, leave }))!;
  const capture = () => actions.capture(() => allowed.value);
  function open() {
    capture()?.confirm({ title: '确认', onOk });
    return confirm.mock.calls.at(-1)?.[0] as Dialog;
  }
  return { scope, targets, blocked, allowed, leave, onOk, capture, open };
}

describe('档案操作的目标和授权复核', () => {
  it('仅快照键和版本，空选、无权、操作中和已卸载时不接受提交', async () => {
    const { capture, allowed, blocked, scope, targets } = setup();
    targets.value = [{ ...first }, { ...second }];
    const action = capture()!;
    expect(action.items).toEqual([{ id: first.id, version: 0 }, { id: second.id, version: 8 }]);
    targets.value.reverse();
    expect(await action.prepare()).toBe(false);
    blocked.value = true;
    expect(capture()).toBeUndefined();
    blocked.value = false;
    allowed.value = false;
    expect(capture()).toBeUndefined();
    allowed.value = true;
    targets.value = [];
    expect(capture()).toBeUndefined();
    targets.value = [{ ...first }];
    scope.stop();
    expect(capture()).toBeUndefined();
  });

  it.each(['target', 'version', 'permission', 'session', 'unmount'])('确认前发生 %s 变化，旧窗消失，不离开编辑器也不提交', async (cause) => {
    const { open, allowed, scope, targets, leave, onOk } = setup();
    const dialog = open();
    if (cause === 'target') targets.value = [{ ...first }];
    if (cause === 'version') targets.value[0].version++;
    if (cause === 'permission') allowed.value = false;
    if (cause === 'session') advanceSession();
    if (cause === 'unmount') scope.stop();
    expect(destroy).toHaveBeenCalledOnce();
    await dialog.onOk();
    expect(leave).not.toHaveBeenCalled();
    expect(onOk).not.toHaveBeenCalled();
    scope.stop();
  });

  it('离开编辑器时重新核对原选择及授权，取消后旧回调失效', async () => {
    const { open, targets, leave, onOk, scope } = setup();
    const firstDialog = open();
    firstDialog.onCancel();
    await firstDialog.onOk();
    expect(leave).not.toHaveBeenCalled();
    leave.mockResolvedValueOnce(false);
    await open().onOk();
    leave.mockImplementationOnce(async () => {
      targets.value = [{ ...first }];
      return true;
    });
    await open().onOk();
    expect(onOk).not.toHaveBeenCalled();
    scope.stop();
  });

  it('保存时的页面忙状态不会销毁正在提交的弹窗，重复确认仅提交一次', async () => {
    const { open, blocked, leave, onOk, scope } = setup();
    leave.mockImplementationOnce(async () => {
      blocked.value = true;
      await Promise.resolve();
      blocked.value = false;
      return true;
    });
    onOk.mockImplementation(() => { blocked.value = true; });
    const dialog = open();
    await Promise.all([dialog.onOk(), dialog.onOk()]);
    expect(leave).toHaveBeenCalledOnce();
    expect(onOk).toHaveBeenCalledOnce();
    expect(destroy).not.toHaveBeenCalled();
    dialog.afterClose();
    scope.stop();
    expect(destroy).not.toHaveBeenCalled();
  });

  it('等待写入响应期间切换账号，立即撤下原档案信息', async () => {
    const { open, blocked, onOk, scope } = setup();
    onOk.mockImplementation(async () => {
      blocked.value = true;
      expect(destroy).not.toHaveBeenCalled();
      advanceSession();
      expect(destroy).toHaveBeenCalledOnce();
    });
    const dialog = open();
    await dialog.onOk();
    await dialog.onOk();
    expect(onOk).toHaveBeenCalledOnce();
    scope.stop();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('提交抛出异常后关闭旧窗，允许重新发起一次确认', async () => {
    const { open, onOk, scope } = setup();
    onOk.mockRejectedValueOnce(new Error('失败'));
    await expect(open().onOk()).rejects.toThrow('失败');
    expect(destroy).toHaveBeenCalledOnce();
    await open().onOk();
    expect(onOk).toHaveBeenCalledTimes(2);
    scope.stop();
  });
});
