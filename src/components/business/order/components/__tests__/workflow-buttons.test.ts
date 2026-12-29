import { describe, expect, it, vi } from 'vitest';
import { purchaseActionAllowed, workflow } from '/@/api/business/order/order-api';
import { groupWorkflowButtons, workflowButtons } from '../workflow-buttons';

vi.mock('/@/lib/axios', () => ({}));

const allowed = () => true;

describe('订单列表操作栏', () => {
  it.each(['productionOrder', 'fabricRequisition', 'accessoryRequisition', 'fabricPurchase', 'accessoryPurchase'] as const)(
    '%s 在选行前已包含各状态可能出现的授权操作，状态切换不会增加按钮',
    (kind) => {
      const { transitions } = workflow(kind);
      const buttons = workflowButtons(transitions, allowed, allowed, allowed);
      expect(buttons.length).toBe(new Set(buttons).size);
      expect(new Set(buttons)).toEqual(new Set(Object.values(transitions).flat()));
      const { primary, more } = groupWorkflowButtons(buttons);
      expect(primary.length).toBeLessThanOrEqual(4);
      expect(more).toContain('delete');
      expect([...primary.flat(), ...more].sort()).toEqual(buttons.slice().sort());
      for (const operations of Object.values(transitions)) {
        for (const pair of primary) {
          expect(pair.filter((op) => operations.includes(op) && purchaseActionAllowed(op, {}, allowed)).length).toBeLessThanOrEqual(1);
        }
      }
    }
  );
  it('无状态查看权不显示流转按钮，隐藏拒绝原因、复审和工厂财审字段时不暴露对应操作', () => {
    const { transitions } = workflow('fabricPurchase');
    expect(workflowButtons(transitions, allowed, () => false, allowed)).toEqual([]);
    const buttons = workflowButtons(transitions, (op) => op !== 'delete', (field) => field === 'status', () => false);
    expect(buttons).toContain('approve');
    for (const op of ['reject', 'delete', 'recheck', 'unrecheck', 'factoryFinance', 'unfactoryFinance']) expect(buttons).not.toContain(op);
  });
  it('仅授权反向操作时以原按钮直达，不显示未授权的正向动作或空菜单', () => {
    const { transitions } = workflow('fabricPurchase');
    const buttons = workflowButtons(transitions, (op) => ['unapprove', 'withdraw'].includes(op), allowed, allowed);
    expect(groupWorkflowButtons(buttons)).toEqual({ primary: [['withdraw'], ['unapprove']], more: [] });
  });
});
