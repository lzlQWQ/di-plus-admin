// 树形下拉的名称允许换行。Ant Design Vue 按估算行高判断是否需要滚动，
// 短树可能在实际内容溢出时仍隐藏滚动条。小树交给浏览器按实际高度滚动。
const nativeLimit = 100;
const listHeight = 256;
const rowHeight = 34;

export function treeScrollProps(nodes: readonly unknown[] | null | undefined, mode: 'expanded' | 'collapsed' | 'simple' = 'expanded') {
  let remaining = nativeLimit;
  function exceedsLimit(items: readonly unknown[]): boolean {
    remaining -= items.length;
    if (remaining < 0) return true;
    for (const item of items) {
      if (item && typeof item === 'object' && 'children' in item && Array.isArray(item.children) && exceedsLimit(item.children)) return true;
    }
    return false;
  }
  if (!nodes || !exceedsLimit(nodes)) return { virtual: false };
  // 折叠首开时只有根行。保证估算总高超过一屏，触发虚拟列表实测换行后的高度。
  // 平铺科目按 pId 识别根行，只需数量下界，避免每次遍历整棵树。
  let visible = mode === 'expanded' ? nativeLimit : nodes.length;
  if (mode === 'simple') {
    visible = nodes.slice(0, nativeLimit).filter((node) => node && typeof node === 'object' && 'pId' in node && node.pId == null).length;
  }
  const listItemHeight = Math.max(rowHeight, Math.floor(listHeight / Math.max(2, visible)) + 1);
  return { virtual: true, listHeight, listItemHeight };
}
