import { describe, expect, it } from 'vitest';
import { treeScrollProps } from '../tree-select';

describe('树形下拉滚动', () => {
  it('小树和空选项不假设节点等高', () => {
    expect(treeScrollProps(undefined).virtual).toBe(false);
    expect(treeScrollProps([{ children: Array(99).fill({}) }]).virtual).toBe(false);
  });

  it('大量子节点按可见区域渲染，达到阈值后不再读取其余分支', () => {
    const other = {
      get children() {
        throw new Error('不应继续遍历');
      },
    };
    const tree = [{ children: Array(1000).fill({}) }, other];
    expect(treeScrollProps(tree)).toMatchObject({ virtual: true, listItemHeight: 34 });
  });

  it('大树首次收起时，少量长根节点也会触发实际行高测量', () => {
    const roots = Array.from({ length: 6 }, () => ({ pId: null, children: Array(20).fill({}) }));
    const simple = [...roots, ...Array(120).fill({ pId: 'parent' })];
    const folded = treeScrollProps(roots, 'collapsed');
    expect(treeScrollProps(simple, 'simple')).toEqual(folded);
    expect(folded.virtual).toBe(true);
    expect(roots.length * folded.listItemHeight!).toBeGreaterThan(folded.listHeight!);
  });
});
