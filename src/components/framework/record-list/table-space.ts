export const selectionColumnWidth = 48;

// 计算可完整显示的连续列数。额外为原生纵向滚动条与表格边框留出空间。
export function fittingColumns(width: number, fields: readonly { width: number }[], required: number) {
  let remaining = width - selectionColumnWidth - 20;
  let count = 0;
  for (const field of fields) {
    remaining -= field.width;
    if (remaining < 0) break;
    count++;
  }
  return Math.min(fields.length, Math.max(required, count));
}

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
      // 分栏只滚表体，保留操作区、表头和计数。切换至展开页签时同一张表会被移出分栏。
      const card = table.closest<HTMLElement>('.archive-columns > .ant-card');
      if (card && embedded) {
        const limit = parseFloat(getComputedStyle(card).maxHeight);
        if (Number.isFinite(limit)) {
          const top = table.getBoundingClientRect().top - card.getBoundingClientRect().top + card.scrollTop;
          const body = card.querySelector<HTMLElement>(':scope > .ant-card-body');
          const padding = body ? parseFloat(getComputedStyle(body).paddingBottom) : 0;
          const header = table.querySelector<HTMLElement>('.ant-table-header, .ant-table-thead');
          const available = Math.max(0, Math.floor(limit - top - padding - footer.offsetHeight - 4));
          // 数据少时计数紧跟最后一行，避免把空白算成可滚动的内容。
          setBodyHeight(Math.max(100, available - (header?.offsetHeight || 40)));
          return;
        }
      }
      if (embedded) {
        table.style.removeProperty('min-height');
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
  for (const el of [layout, table, footer, ...Array.from(layout.querySelectorAll('.query-form,.table-btn-block,.variant-tools,.ant-card-head,.ant-tabs-nav'))])
    observer.observe(el);
  update();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    table.style.removeProperty('min-height');
  };
}
