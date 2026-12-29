import { describe, expect, it, vi } from 'vitest';
import { pendingReads } from '../pending-read';

describe('表单选项并发读取', () => {
  it('只复用相同的在途请求，每个表单独立拥有选项', async () => {
    const reads = pendingReads<{ data: string[] }>();
    const load = vi.fn(async () => ({ data: ['甲'] }));
    const first = reads.read('a', () => true, load).then((value) => value.data.pop());
    const second = reads.read('a', () => true, load);
    await first;
    expect((await second).data).toEqual(['甲']);
    expect(load).toHaveBeenCalledOnce();
    await reads.read('a', () => true, load);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('切换授权或保存后重新请求，旧响应不释放新请求', async () => {
    const reads = pendingReads<number>();
    const load = vi.fn(async () => 2);
    let finish!: (value: number) => void;
    const old = reads.read('a', () => false, load);
    const next = reads.read('a', () => true, () => new Promise((done) => { finish = done; }));
    await old;
    const same = reads.read('a', () => true, load);
    reads.clear();
    await reads.read('a', () => true, load);
    finish(1);
    expect(await Promise.all([next, same])).toEqual([1, 1]);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('请求失败可重试，不同参数不合并', async () => {
    const reads = pendingReads<string>();
    const failed = reads.read('a', () => true, async () => { throw new Error('失败'); });
    const other = reads.read('b', () => true, async () => '乙');
    await expect(failed).rejects.toThrow('失败');
    expect(await other).toBe('乙');
    expect(await reads.read('a', () => true, async () => '甲')).toBe('甲');
  });
});
