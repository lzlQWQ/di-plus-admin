export const selectionColumnWidth = 48;

// 只固定当前列设置中连续排在最左边的标识列。始终留出可读的一列以及边框、滚动条空间。
export function pinLeadingColumns<T extends { dataIndex?: string; key?: string; width?: number | string; fixed?: unknown }>(
  columns: T[], fields: readonly string[], width: number, selectionWidth: number
): T[] {
  if (!width || !fields.length || columns.some((column) => column.fixed)) return columns;
  let room = width - selectionWidth - 20;
  let count = 0;
  while (count + 1 < columns.length) {
    const column = columns[count];
    if (!fields.includes(column.dataIndex || column.key || '')) break;
    room -= Number(column.width) || 160;
    // 短标识列之后还有动态引用列。按剩余列中最宽的默认宽度预留，手动拉宽的列最多预留 272px。
    if (columns.some((next, index) => index > count && room < Math.max(128, Math.min(272, Number(next.width) || 160)))) break;
    count++;
  }
  if (!count) return columns;
  return columns.map((column, index) => index < count ? { ...column, fixed: 'left' } : column);
}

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
export function observeTableSpace(table: HTMLElement, setBodyHeight: (height: number) => void, fitRows = false) {
  const layout = table.closest<HTMLElement>('.record-panel-body, .admin-layout-content, .help-doc-content');
  if (!layout) return;
  let host = table.parentElement;
  while (host && host !== layout && !host.querySelector(':scope > .query-table-page')) host = host.parentElement;
  const footer = host?.querySelector<HTMLElement>(':scope > .query-table-page');
  if (!host || !footer || !(table.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
  const embedded = !!table.closest('.variant') || host.querySelectorAll(':scope > .record-table').length > 1;
  let frame = 0;
  let observedHead: HTMLElement | null = null;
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
      // 开启固定表头时 Ant 会替换原 thead，列宽或表头换行也会改变所需空间。
      if (head !== observedHead) {
        if (observedHead) observer.unobserve(observedHead);
        if (head) observer.observe(head);
        observedHead = head;
      }
      const top = table.getBoundingClientRect().top - layout.getBoundingClientRect().top + layout.scrollTop;
      const footerStyle = getComputedStyle(footer);
      let inset = 4 + (parseFloat(footerStyle.marginTop) || 0) + (parseFloat(footerStyle.marginBottom) || 0);
      for (let parent = table.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        inset += parseFloat(css.paddingBottom) + parseFloat(css.borderBottomWidth);
        if (parent === layout) break;
        inset += Math.max(0, parseFloat(css.marginBottom) || 0);
      }
      // 居中短表以窗口允许的最大高度为上限，避免按初次空表的高度反复缩小。
      const dialog = fitRows ? layout.closest<HTMLElement>('.record-panel.centered[data-fit-table]') : null;
      const limit = dialog && parseFloat(getComputedStyle(dialog).maxHeight);
      const extra = dialog && limit && Number.isFinite(limit) ? Math.max(0, limit - dialog.offsetHeight) : 0;
      const available = Math.floor(layout.clientHeight + extra - top - footer.offsetHeight - inset);
      const headerHeight = head?.offsetHeight || 40;
      // 矮屏的面板正文可以滚动。为换行后的两条记录和横滚条保留空间。
      const space = Math.max(layout.classList?.contains('record-panel-body') ? 156 : 100, available - headerHeight - 3);
      // 审批等仅展示所选行的短表，让横滚条和计数紧跟最后一行，长表仍使用同一滚动上限。
      if (!fitRows) {
        table.style.minHeight = Math.max(0, available) + 'px';
        table.style.setProperty('--record-body-height', space + 'px');
      }
      setBodyHeight(space);
    });
  };
  const observer = new ResizeObserver(update);
  // 档案摘要异步返回时只会改变表格的起点，面板本身的尺寸不变。
  if (layout.classList?.contains('record-panel-body')) {
    for (const child of Array.from(layout.children)) observer.observe(child);
  }
  for (const el of [layout, table, footer, ...Array.from(layout.querySelectorAll('.query-form,.table-btn-block,.variant-tools,.ant-card-head,.ant-tabs-nav'))])
    observer.observe(el);
  update();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    table.style.removeProperty('min-height');
    table.style.removeProperty('--record-body-height');
  };
}
