import type { BasicCurrencyVO } from '/@/api/business/basic/currency/currency-model';
import type { Id } from '/@/types/id';
import type { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';

type Permissions = Pick<ReturnType<typeof useUserStore>, 'hasPermission' | 'canViewField'>;
export type LinkField = 'voucherSubjectId' | 'covenantId';

export function canSelectSubject(user: Permissions) {
  return user.hasPermission('supply:subject:query') &&
    ['number', 'name', 'status'].every((key) => user.canViewField('supplySubject', key));
}

export function canSelectArchive(user: Permissions, key: LinkField) {
  return key === 'voucherSubjectId'
    ? canSelectSubject(user)
    : user.hasPermission('basic:covenant:query') &&
        ['covenantType', 'name'].every((field) => user.canViewField('basicCovenant', field));
}

export function canReadStandardMoney(user: Permissions) {
  return user.hasPermission('basic:currency:query') &&
    ['baseFlag', 'standardId', 'code', 'name'].every((key) => user.canViewField('basicCurrency', key));
}

// 会话内撤回来源权限时，立即遮住已有的关联标签，独立手填的历史文字仍按本档字段权显示。
export function visibleArchiveRows<T extends Partial<Record<LinkField, Id | null>>>(user: Permissions, rows: T[]) {
  const subject = canSelectSubject(user);
  const covenant = canSelectArchive(user, 'covenantId');
  if (subject && covenant) return rows;
  return rows.map((row) => {
    const hideSubject = !subject && !!row.voucherSubjectId;
    const hideCovenant = !covenant && !!row.covenantId;
    if (!hideSubject && !hideCovenant) return row;
    return {
      ...row,
      ...(hideSubject ? { voucherSubjectId: null, voucherSubjectName: null } : {}),
      ...(hideCovenant ? { covenantId: null, covenantName: null } : {}),
    };
  });
}

// 币种详情的所属本位币以「编码 · 名称」展示，地址快照沿用旧版的名称。
export function standardMoney(row: BasicCurrencyVO) {
  if (row.baseFlag === true) return row.name?.trim();
  if (row.baseFlag !== false || !row.standardId || !row.standardName) return undefined;
  const delimiter = ' · ';
  const split = row.standardName.indexOf(delimiter);
  return (split === -1 ? row.standardName : row.standardName.slice(split + delimiter.length)).trim();
}

type CurrencySnapshot = { exchangeRate?: string | null; standardMoney?: string | null };

export function currencySnapshots(
  source: BasicCurrencyVO,
  before: CurrencySnapshot,
  allowed: Record<keyof CurrencySnapshot, boolean>
) {
  const empty: CurrencySnapshot = {};
  const occupied: CurrencySnapshot = {};
  const labels: string[] = [];
  if (allowed.exchangeRate && source.exchangeRate && displayDecimal(source.exchangeRate) !== displayDecimal(before.exchangeRate)) {
    if (before.exchangeRate) {
      labels.push('汇率');
      occupied.exchangeRate = source.exchangeRate;
    } else empty.exchangeRate = source.exchangeRate;
  }
  const name = allowed.standardMoney ? standardMoney(source) : undefined;
  if (name && name.length <= 80 && before.standardMoney?.trim() !== name) {
    if (before.standardMoney?.trim()) {
      labels.push('本位币');
      occupied.standardMoney = name;
    } else empty.standardMoney = name;
  }
  return { empty, occupied, labels };
}
