import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { PermissionFilter } from '/@/store/modules/system/role';
import type { Id } from '/@/types/id';

type Catalog = ReadonlyArray<{ id: string; text: string }>;
type Part = { id: string; start: number; length: number };
type Row = { key: string; top: number };
type Scroll = { tools: number; actions: number; footer: number; pane: number };

interface ListPosition {
  page: number;
  size: number;
  words: Part[];
  row?: Row;
  scroll: number;
  controls?: Scroll;
}
export interface MenuPosition extends ListPosition {
  modules: Id[];
  state: PermissionFilter;
  type?: number;
  showCode: boolean;
  expand: boolean;
  disclosures: [Id, boolean][];
}
export interface ScopePosition extends ListPosition {
  modules: number[];
  state: string;
  filter?: number | string;
  headers: { filters: { field: string; word: Part }[]; sort?: HeaderQuery['headerSort'] };
}

// 只保存当前可见目录中的坐标，不保留输入文本、人员、授权明细或待提交的批量设置。
function locate(catalog: Catalog, term: string): Part | undefined {
  if (!term || term.length > 80) return;
  const needle = term.toLowerCase();
  for (const { id, text } of catalog) {
    const start = text.toLowerCase().indexOf(needle);
    if (start >= 0) return { id, start, length: term.length };
  }
}
function read(catalog: Catalog, part: Part) {
  const text = catalog.find(item => item.id === part.id)?.text;
  if (text && part.start + part.length <= text.length) return text.slice(part.start, part.start + part.length);
}
export function captureWords(catalog: Catalog, keyword: string) {
  const words = keyword.trim().split(/\s+/).filter(Boolean);
  if (words.length > 12) return [];
  const parts: Part[] = [];
  for (const word of words) {
    const part = locate(catalog, word);
    if (!part) return [];
    parts.push(part);
  }
  return parts;
}
export function readWords(catalog: Catalog, parts: Part[]) {
  const words = parts.map(part => read(catalog, part));
  return words.every(Boolean) ? words.join(' ') : '';
}
const scopeFields = new Set(['dataScopeTypeName', 'dataScopeTypeDesc', 'viewType']);
export function captureScopeHeaders(catalog: Catalog, query: HeaderQuery): ScopePosition['headers'] {
  const filters = (query.headerFilters ?? []).flatMap(({ field, value }) => {
    const word = scopeFields.has(field) && locate(catalog, value);
    return word ? [{ field, word }] : [];
  });
  const sort = query.headerSort;
  return { filters, sort: sort && scopeFields.has(sort.field) ? { field: sort.field, asc: sort.asc } : undefined };
}
export function readScopeHeaders(catalog: Catalog, headers: ScopePosition['headers']): HeaderQuery {
  const headerFilters = headers.filters.flatMap(({ field, word }) => {
    const value = read(catalog, word);
    return value ? [{ field, value }] : [];
  });
  return { headerFilters, headerSort: headers.sort && { ...headers.sort } };
}

export function pageFor(position: Pick<ListPosition, 'size' | 'page'>, length: number, index: number) {
  const last = Math.max(1, Math.ceil(length / position.size));
  return Math.max(1, Math.min(last, index >= 0 ? Math.floor(index / position.size) + 1 : position.page));
}

function controls(list?: HTMLElement) {
  const pane = list?.closest?.<HTMLElement>('.role-setting .ant-tabs-tabpane-active');
  const find = (name: string) => pane?.querySelector<HTMLElement>(name);
  return { pane, tools: find('.permission-tools'), actions: find('.permission-actions'), footer: find('.role-footer') };
}
export function captureControls(list?: HTMLElement): Scroll | undefined {
  const { pane, tools, actions, footer } = controls(list);
  if (pane) return { pane: pane.scrollTop, tools: tools?.scrollTop ?? 0, actions: actions?.scrollTop ?? 0, footer: footer?.scrollTop ?? 0 };
}
export function restoreControls(list: HTMLElement | undefined, saved?: Scroll) {
  if (!saved) return;
  const nodes = controls(list);
  for (const key of ['tools', 'actions', 'footer', 'pane'] as const) {
    const element = nodes[key];
    if (element) element.scrollTop = saved[key];
  }
}

function visibleRows(list: HTMLElement) {
  return Array.from(list.querySelectorAll<HTMLElement>('[data-menu-key], tr[data-row-key]'));
}
export function captureList(list?: HTMLElement, pageKeys?: ReadonlySet<string>) {
  const position: Pick<ListPosition, 'row' | 'scroll' | 'controls'> = {
    scroll: list?.scrollTop ?? 0,
    controls: captureControls(list),
  };
  if (!list?.getBoundingClientRect || !list.querySelectorAll) return position;
  const bounds = list.getBoundingClientRect();
  for (const item of visibleRows(list)) {
    const rect = item.getBoundingClientRect();
    const key = item.dataset.menuKey || item.dataset.rowKey;
    // 菜单树每页都带上级目录，重复的目录行不能作为翻页定位依据。
    if (key && (!pageKeys || pageKeys.has(key)) && rect.bottom > bounds.top && rect.top < bounds.bottom) {
      position.row = { key, top: rect.top - bounds.top };
      break;
    }
  }
  return position;
}
export function restoreList(list: HTMLElement | undefined, saved: Pick<ListPosition, 'row' | 'scroll' | 'controls'>) {
  if (!list?.getBoundingClientRect || !list.querySelectorAll) return;
  const anchor = saved.row;
  const row = anchor && visibleRows(list).find(item => (item.dataset.menuKey || item.dataset.rowKey) === anchor.key);
  if (anchor && row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.top;
  else list.scrollTop = anchor ? 0 : saved.scroll;
  restoreControls(list, saved.controls);
}
