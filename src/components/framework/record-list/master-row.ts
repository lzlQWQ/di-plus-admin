// 主从编辑表单的左侧选择行。右侧更新及离开确认由业务表单负责，勾选与选择互不影响。
export function masterRow(active: boolean, first: boolean, select: () => void) {
  return {
    tabindex: active || first ? 0 : -1,
    'aria-selected': active,
    onClick(event: MouseEvent) {
      if (event.detail > 1 || (event.target as Element).closest('.ant-table-selection-column,button,a,input,select,textarea')) return;
      select();
    },
    onKeydown(event: KeyboardEvent) {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) select();
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const current = event.currentTarget as HTMLElement;
        const adjacent = event.key === 'ArrowUp' ? current.previousElementSibling : current.nextElementSibling;
        if (adjacent instanceof HTMLElement && adjacent.hasAttribute('tabindex')) {
          adjacent.focus();
          adjacent.click();
        }
      }
    },
  };
}
