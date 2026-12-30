import type { FieldPermissionCatalogGroup } from '/@/api/system/permission-model';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { captureControls } from '../../permission-position';

export type StatusFilter = 'create' | 'granted' | 'editable' | 'all' | 'changed' | 'unauthorized' | 'viewOnly';

interface Word {
  resource: string;
  field?: string;
  code: boolean;
  offset: number;
  length: number;
}

interface Header {
  resource: string;
  sort?: HeaderQuery['headerSort'];
  filters: { field: string; value: Word | string }[];
}

export interface FieldPosition {
  related: boolean;
  modules: string[];
  status: StatusFilter;
  words: Word[];
  headers: Header[];
  expanded: string[];
  collapsed: string[];
  size: number;
  page: number;
  row?: { resource: string; field?: string; top: number };
  controls?: ReturnType<typeof captureControls>;
}

// 只记录目录中的定位坐标。自定义检索词、字段名称、权限值、撤销历史和待提交改动均不进入恢复对象。
function findWord(groups: FieldPermissionCatalogGroup[], term: string, fieldOnly = false): Word | undefined {
  if (!term || term.length > 80) return;
  for (const group of groups) {
    const resource = group.resourceCode;
    const locate = (text: string, code: boolean, field?: string) => {
      const offset = text.toLowerCase().indexOf(term.toLowerCase());
      if (offset >= 0) return { resource, field, code, offset, length: term.length };
    };
    const moduleHit = !fieldOnly && (locate(resource, true) || locate(group.resourceName, false));
    if (moduleHit) return moduleHit;
    for (const item of group.fields) {
      const hit = locate(item.fieldName, false, item.fieldCode) || (!fieldOnly && locate(item.fieldCode, true, item.fieldCode));
      if (hit) return hit;
    }
  }
}

const columns = new Set(['fieldName', 'canView', 'canEdit', 'canCreate']);
const booleans = new Set(['是', '否', '1', '0', 'true', 'false']);

export function captureFilters(groups: FieldPermissionCatalogGroup[], keyword: string, queries: Record<string, HeaderQuery>) {
  const words: Word[] = [];
  const tokens = keyword.trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= 12) {
    for (const term of tokens) {
      const word = findWord(groups, term);
      if (!word) {
        words.length = 0;
        break;
      }
      words.push(word);
    }
  }
  const headers: Header[] = [];
  for (const group of groups) {
    const query = queries[group.resourceCode];
    if (!query?.headerSort && !query?.headerFilters?.length) continue;
    const filters: Header['filters'] = [];
    for (const { field, value } of query.headerFilters ?? []) {
      if (!columns.has(field)) continue;
      const safe = field === 'fieldName' ? findWord([group], value, true) : booleans.has(value) ? value : undefined;
      if (safe) filters.push({ field, value: safe });
    }
    const sort = query.headerSort;
    headers.push({
      resource: group.resourceCode,
      filters,
      sort: sort && columns.has(sort.field) ? { field: sort.field, asc: sort.asc } : undefined,
    });
  }
  return { words, headers };
}

export function readFilters(groups: FieldPermissionCatalogGroup[], position: FieldPosition) {
  const catalog = new Map(groups.map((group) => [group.resourceCode, group]));
  const read = (word: Word) => {
    const group = catalog.get(word.resource);
    if (!group) return;
    const item = word.field ? group.fields.find((entry) => entry.fieldCode === word.field) : undefined;
    if (word.field && !item) return;
    const label = item ? (word.code ? item.fieldCode : item.fieldName) : (word.code ? group.resourceCode : group.resourceName);
    if (word.offset + word.length <= label.length) return label.slice(word.offset, word.offset + word.length);
  };
  const words = position.words.map(read);
  const headers: Record<string, HeaderQuery> = Object.create(null);
  for (const { resource, sort, filters } of position.headers) {
    if (!catalog.has(resource)) continue;
    const headerFilters = filters.flatMap(({ field, value }) => {
      const resolved = typeof value === 'string' ? value : read(value);
      return resolved ? [{ field, value: resolved }] : [];
    });
    headers[resource] = { headerSort: sort && { ...sort }, headerFilters };
  }
  return { keyword: words.every(Boolean) ? words.join(' ') : '', headers };
}

export function captureRow(list?: HTMLElement): FieldPosition['row'] {
  if (!list?.getBoundingClientRect || !list.querySelectorAll) return;
  const bounds = list.getBoundingClientRect();
  for (const group of Array.from(list.querySelectorAll<HTMLElement>('[data-resource-group]'))) {
    const resource = group.dataset.resourceGroup;
    const rect = group.getBoundingClientRect();
    if (!resource || rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
    for (const field of Array.from(group.querySelectorAll<HTMLElement>('[data-field][data-action="view"]'))) {
      const area = field.getBoundingClientRect();
      if (area.bottom > bounds.top && area.top < bounds.bottom) {
        return { resource, field: field.dataset.field, top: area.top - bounds.top };
      }
    }
    return { resource, top: rect.top - bounds.top };
  }
}

export function restoreRow(list: HTMLElement | undefined, row: FieldPosition['row']) {
  if (!row || !list?.getBoundingClientRect || !list.querySelectorAll) return;
  const group = Array.from(list.querySelectorAll<HTMLElement>('[data-resource-group]')).find((item) => item.dataset.resourceGroup === row.resource);
  if (!group) return;
  const field = row.field && Array.from(group.querySelectorAll<HTMLElement>('[data-field][data-action="view"]')).find((item) => item.dataset.field === row.field);
  const target = field || group;
  const offset = row.field && !field ? 0 : row.top;
  list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top - offset;
}
