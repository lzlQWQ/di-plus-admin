import { CloseOutlined } from '@ant-design/icons-vue';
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

export function confirmChanges(labels: string[], canSave: boolean, action = '保存', destination = '关闭', scope = ''): Promise<LeaveDecision> {
  const switching = destination === '上一条' || destination === '下一条';
  const verb = switching ? '切换' : destination;
  const target = switching ? '切换到' + destination : destination === '返回' ? '返回列表' : destination;
  const names = [...new Set(labels.map((name) => name.replace(/[：:*\s]+$/g, '')).filter(Boolean))];
  const tags = names.map((name) => h('strong', name));
  const summary = tags.slice(0, 3);
  if (tags.length > 3) {
    summary.push(h('details', [
      h('summary', '查看其余 ' + (tags.length - 3) + ' 项'),
      h('div', { class: 'record-change-list' }, tags.slice(3)),
    ]));
  }
  return new Promise((resolve) => {
    let decision: LeaveDecision | undefined;
    const choose = (choice: LeaveDecision) => {
      // 退场动画结束前按钮仍可能收到点击，不能反转已经确认的决定。
      if (decision !== undefined) return;
      decision = choice;
      modal.destroy();
    };
    const modal = Modal.confirm({
      title: canSave ? '是否' + (action === '保存' ? '保存修改' : action) + '后' + target + '？' : '放弃本次修改并' + target + '？',
      centered: true,
      width: 488,
      maskClosable: false,
      keyboard: true,
      closable: true,
      autoFocusButton: null,
      closeIcon: h(CloseOutlined, { title: '继续编辑' }),
      content: h('div', {
        onVnodeMounted({ el }) {
          const button = (el as HTMLElement).closest('.ant-modal-content')?.querySelector<HTMLButtonElement>('.ant-modal-close');
          if (!button) return;
          button.setAttribute('aria-label', '继续编辑');
          requestAnimationFrame(() => button.isConnected && button.focus({ preventScroll: true }));
        },
      }, [
        h('div', scope || (canSave ? '不保存就' + target + '，本次修改将丢失。' : '放弃后，本次修改将丢失。')),
        summary.length ? h('div', { class: 'record-change-list' }, summary) : null,
      ]),
      footer: h('div', { class: 'record-change-actions' }, canSave ? [
        h(Button, { onClick: () => choose('discard') }, () => '不保存并' + verb),
        h(Button, { type: 'primary', onClick: () => choose('save') }, () => action + '并' + verb),
      ] : [
        h(Button, { onClick: () => choose('stay') }, () => '继续编辑'),
        h(Button, { onClick: () => choose('discard') }, () => '放弃并' + verb),
      ]),
      afterClose: () => resolve(decision ?? 'stay'),
    });
  });
}

export function markChanges(root: HTMLElement, keys: string[], labels: Record<string, string>) {
  if (!keys.length) return [];
  const names = new Map<string, string>();
  const fields = Array.from(root.querySelectorAll<HTMLElement>('.ant-form-item,[data-change-field]'));
  for (const element of fields) {
    const label = element.querySelector<HTMLLabelElement>('.ant-form-item-label label');
    const id = label?.htmlFor || element.querySelector<HTMLElement>('[id]')?.id || '';
    const key = element.dataset.changeField || keys.find((entry) => id === entry || id.endsWith('_' + entry));
    if (key && keys.includes(key)) {
      const text = label?.textContent?.replace(/[：:*\s]+$/g, '');
      if (text) names.set(key, text);
    }
  }
  return keys.map((key) => {
    const name = labels[key] || names.get(key) || '其他资料';
    const group = fields.find((element) => element.dataset.changeField === key);
    const cells = new Set(
      Array.from(group?.querySelectorAll<HTMLElement>('[data-record-cell]') || [], (cell) => cell.dataset.recordCell).filter(
        (value): value is string => !!value
      )
    );
    return { key, name: cells.size && cells.size <= 3 ? name + ' · ' + [...cells].join('、') : name };
  });
}
