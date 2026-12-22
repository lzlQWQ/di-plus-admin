// 从表头到页尾的可用高度随查询区、工具栏、窗口和分页控件换行变化。
export function observeTableSpace(table: HTMLElement, setBodyHeight: (height: number) => void) {
  const layout = table.closest<HTMLElement>('.record-panel-body, .admin-layout-content, .help-doc-content');
  if (!layout) return;
  let host = table.parentElement;
  while (host && host !== layout && !host.querySelector(':scope > .query-table-page')) host = host.parentElement;
  const footer = host?.querySelector<HTMLElement>(':scope > .query-table-page');
  if (!host || !footer || !(table.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
  const embedded = !!table.closest('.variant') || host.querySelectorAll(':scope > .record-table').length > 1;
  let frame = 0;
  const update = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!table.isConnected || !table.offsetWidth || !footer.isConnected) return;
      if (embedded) {
        setBodyHeight(Math.max(120, Math.floor(layout.clientHeight * 0.42)));
        return;
      }
      const head = table.querySelector<HTMLElement>('.ant-table-header, .ant-table-thead');
      const top = table.getBoundingClientRect().top - layout.getBoundingClientRect().top + layout.scrollTop;
      let inset = 4;
      for (let parent = table.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        inset += parseFloat(css.paddingBottom) + parseFloat(css.borderBottomWidth);
        if (parent === layout) break;
        inset += Math.max(0, parseFloat(css.marginBottom) || 0);
      }
      const available = Math.floor(layout.clientHeight - top - footer.offsetHeight - inset);
      const headerHeight = head?.offsetHeight || 40;
      const space = Math.max(100, available - headerHeight - 3);
      table.style.minHeight = Math.max(0, available) + 'px';
      setBodyHeight(space);
    });
  };
  const observer = new ResizeObserver(update);
  for (const el of [layout, table, footer, ...Array.from(layout.querySelectorAll('.query-form,.table-btn-block,.ant-card-head,.ant-tabs-nav'))])
    observer.observe(el);
  update();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    table.style.removeProperty('min-height');
  };
}
