import { h } from 'vue';
import { Button, Modal } from 'ant-design-vue';

export type LeaveDecision = 'stay' | 'discard' | 'save';

import { draftValue } from './draft-value';

// 只在窗口内比较表单草稿，提示与日志均不输出字段值。
export function snapshot(draft?: object) {
  return Object.fromEntries(Object.entries(draft || {}).map(([key, value]) => [key, draftValue(value)]));
}

export function changedKeys(before: ReturnType<typeof snapshot>, draft: object) {
  const after = snapshot(draft);
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key]);
}

export function confirmChanges(labels: string[], canSave: boolean, action = '保存'): Promise<LeaveDecision> {
  return new Promise((resolve) => {
    let decision: LeaveDecision = 'stay';
    const choose = (choice: LeaveDecision) => {
      decision = choice;
      modal.destroy();
    };
    const modal = Modal.confirm({
      title: canSave ? '有未保存的修改，是否' + action + '？' : '有未保存的修改，确定放弃吗？',
      centered: true,
      width: 488,
      maskClosable: false,
      content: h('div', [
        h('div', '放弃后，以下修改将丢失。'),
        h(
          'div',
          { class: 'record-change-list' },
          (labels.length ? labels : ['当前记录']).map((label) => h('strong', label))
        ),
      ]),
      footer: h('div', { class: 'record-change-actions' }, [
        h(Button, { danger: true, type: 'text', onClick: () => choose('discard') }, () => '放弃修改'),
        h(Button, { onClick: () => choose('stay') }, () => '继续编辑'),
        canSave && h(Button, { type: 'primary', onClick: () => choose('save') }, () => action + '并退出'),
      ]),
      afterClose: () => resolve(decision),
    });
  });
}

export function markChanges(root: HTMLElement, keys: string[], labels: Record<string, string>) {
  const names = new Map<string, string>();
  const fields = root.querySelectorAll<HTMLElement>('.ant-form-item,[data-change-field]');
  for (const element of Array.from(fields)) {
    const label = element.querySelector<HTMLLabelElement>('.ant-form-item-label label');
    const id = label?.htmlFor || element.querySelector<HTMLElement>('[id]')?.id || '';
    const key = element.dataset.changeField || keys.find((entry) => id === entry || id.endsWith('_' + entry));
    const active = !!key && keys.includes(key);
    element.toggleAttribute('data-record-modified', active);
    if (active && key) {
      const text = label?.textContent?.replace(/[：:*\s]+$/g, '');
      if (text) names.set(key, text);
    }
  }
  return keys.map((key) => {
    const name = labels[key] || names.get(key) || '其他资料';
    const group = Array.from(fields).find((element) => element.dataset.changeField === key);
    const cells = new Set(Array.from(group?.querySelectorAll<HTMLElement>('[data-record-cell]') || [], (cell) => cell.dataset.recordCell));
    return { key, name: cells.size && cells.size <= 3 ? name + ' · ' + [...cells].join('、') : name };
  });
}
