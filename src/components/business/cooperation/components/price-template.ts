import type { Line } from '/@/api/business/cooperation/cooperation-api';
import { text } from '/@/components/business/cooperation/components/detail-lines';
import { compareNumber, displayDecimal } from '/@/lib/decimal';

export type PriceTarget = {
  key: string;
  lineNo: number;
  styleId?: string;
  styleName?: string;
  color?: string;
  size?: string;
  price?: string;
};
export type PriceChange = { key: string; price: string };

export function decimalIssue(value: unknown) {
  return value != null && value !== '' && !/^\d{1,18}(?:\.\d{1,8})?$/.test(displayDecimal(value));
}

function priceKey(row: Line | PriceTarget) {
  return JSON.stringify([row.styleId, text(row.color) || '', text(row.size) || '']);
}

// 同款色码出现缺价或多个不同工价时，整组不可带入。零工价有效，精度按十进制原文比较。
export function priceMatches(targets: readonly PriceTarget[], lines: readonly Line[]) {
  const sources = new Map<string, { price?: string; issue?: string }>();
  for (const row of lines) {
    if (row.lineType !== 'OUTPUT' || !row.styleId) continue;
    const key = priceKey(row);
    const previous = sources.get(key);
    if (previous?.issue) continue;
    const price = text(row.price);
    if (!price || decimalIssue(price)) sources.set(key, { issue: price ? '来源工价无效' : '来源缺价' });
    else if (previous?.price && compareNumber(previous.price, displayDecimal(price)) !== 0) sources.set(key, { issue: '同款色码多价' });
    else sources.set(key, { price: displayDecimal(price) });
  }
  return targets.map((target) => {
    const source = sources.get(priceKey(target));
    const oldPrice = displayDecimal(target.price);
    const newPrice = source?.price;
    const issue = !target.styleId ? '请先填写款号'
      : !source ? '未匹配款色码'
      : source.issue || (compareNumber(oldPrice, newPrice) === 0 ? '工价相同' : undefined);
    return { ...target, oldPrice, newPrice, result: issue || (target.price ? '替换工价' : '填入工价'), selectable: !issue && !!newPrice };
  });
}
