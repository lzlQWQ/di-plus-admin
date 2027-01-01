// 沿用通用上传组件的十张上限。上传结果只取有效主键，不提交名称、地址或临时标识。
export const SALE_PROOF_LIMIT = 10;
type RecordValues = Record<string, unknown>;
type Selection = readonly { id?: string }[];

function isKey(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807');
}

function checked(input: unknown): string[] | undefined {
  if (!Array.isArray(input) || input.length > SALE_PROOF_LIMIT || !input.every(isKey) || new Set(input).size !== input.length) return;
  return [...input];
}

export function selectedProofs(items: Selection) {
  return checked(items.map((item) => item.id));
}

// 兼容单图详情。若整组首图与旧字段不一致，不可用其一覆盖另一组。
export function storedProofs(row?: RecordValues) {
  const first = row?.receiptImage;
  if (row?.receiptImages === undefined) return checked(first == null || first === '' ? [] : [first]);
  const ids = checked(row.receiptImages);
  if (ids && (ids[0] ?? '') === (first ?? '')) return ids;
}

export function sameProofs(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, index) => b[index] === id);
}

export function proofChanges(draft: RecordValues, original: RecordValues | undefined, writable: boolean) {
  if (!writable) return {};
  const next = storedProofs(draft);
  const old = storedProofs(original);
  if (!next || !old) return;
  return sameProofs(next, old) ? {} : { receiptImages: next };
}

function usablePreview(value: unknown): value is string {
  return typeof value === 'string' && /^(?:\/(?!\/)|https?:\/\/)/i.test(value);
}

// 按文件键对应临时地址，列表未返回的图也能在详情移除。不得按数组位置、文件名或原单号码猜测。
export function proofDisplay(row: RecordValues | undefined, visible: boolean, title: string) {
  if (!visible || !row) return [];
  const ids = storedProofs(row);
  if (!ids) return [];
  const previews = row.receiptPreviews;
  return ids.map((id, index) => {
    const saved = previews && typeof previews === 'object' && Object.hasOwn(previews, id) ? Reflect.get(previews, id) : undefined;
    const url = saved ?? (index === 0 ? row.receiptPreview : undefined);
    const fileUrl = usablePreview(url) ? url : undefined;
    return {
      id, fileUrl, fileType: 'image/png',
      fileName: title + ' ' + (index + 1) + (fileUrl ? '' : '（预览失效）'),
    };
  });
}

// 原图只有顺序或附图变化也必须出现在变更摘要，禁止将原键和链接交给通用变更记录。
export function proofSummary(draft: RecordValues, original: RecordValues | undefined, visible: boolean) {
  const summary: RecordValues = { ...draft };
  delete summary.receiptImage;
  delete summary.receiptImages;
  delete summary.receiptPreview;
  delete summary.receiptPreviews;
  if (!visible) return summary;
  const current = storedProofs(draft);
  const old = storedProofs(original);
  if (current?.length) summary.receiptImage = old?.length && !sameProofs(old, current) ? '已更换' : '已附图';
  else if (old?.length && current) summary.receiptImage = '已移除';
  return summary;
}
