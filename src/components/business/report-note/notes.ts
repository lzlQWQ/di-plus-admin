import { computed, shallowRef, ref, watch } from 'vue';
import { activePreset, changedValues, extensionLabel, fieldIssue, filterValues, personField, reconcileDraft, type Values, type Visible } from '../design/page-design';
import type { Module } from '../design/modules';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface NoteValue {
  version: number;
  extensions: Values;
}
export interface NoteQuery {
  noteFilter?: string;
  noteSort?: string;
  noteAsc?: boolean;
}
export type NoteRow = { note?: NoteValue | null };
export type NoteTarget = { id: string; label: string; summary?: string; detail?: string; note: NoteValue };
export type NoteChange = { id: string } & NoteValue;

// 仅用于同一会话、同一原行与版本的布局重读。提交值重新按新增或编辑权、类型、选项和新规则收窄。
export function reconcileNote(previous: Visible[], current: Visible[], draft: Values, original: Values, creating: boolean, editable: boolean) {
  const result = reconcileDraft(previous, current, draft, original, creating, editable);
  const changes = changedValues(current, result.values, result.initial, creating);
  for (const entry of current) {
    const { field, options } = entry;
    const code = field.code;
    const unavailable = (values?: string[]) => (field.dictionary || personField(field)) &&
      values?.some(value => !options.some(option => option.id === value));
    if (unavailable(result.initial[code])) {
      delete result.initial[code];
      if (!Object.hasOwn(changes, code)) delete result.values[code];
    }
    if (!Object.hasOwn(changes, code)) continue;
    if (!unavailable(changes[code]) && !fieldIssue([entry], result.values, original, creating)) continue;
    if (result.initial[code]) result.values[code] = [...result.initial[code]];
    else delete result.values[code];
    result.count--;
    result.discarded++;
  }
  return result;
}

// 同一批行连续输入时复用集合，避免每个按键都刷新其他行的编辑器。
export function useChangedNoteIds(read: () => readonly { id: string }[]) {
  return computed<Set<string>>((previous) => {
    const rows = read();
    if (previous && previous.size === rows.length && rows.every(({ id }) => previous.has(id))) return previous;
    return new Set(rows.map(({ id }) => id));
  });
}

/** 仅为有稳定主键的报表明细接入独立备注。未开放的汇总和历史事件不发送相关条件。 */
export function useReportNote(module: Module | undefined, enabled: () => boolean = () => true) {
  const fields = shallowRef<Visible[]>([]);
  const filters = ref<Values>({});
  const suspended = ref(false);
  const active = computed(() => !!module && enabled());
  const listed = computed(() => active.value ? fields.value.filter(({ field }) => field.active && field.inList) : []);
  const searchable = computed(() => listed.value.filter(({ field }) => field.searchable));
  const display = (row: object, key: string) => {
    const item = listed.value.find(({ field }) => key === 'note_' + field.code);
    return item ? extensionLabel(item, (row as NoteRow).note?.extensions) || '—' : '';
  };
  const columns = computed(() => listed.value.map(({ field }) => ({
    dataIndex: 'note_' + field.code,
    title: '备注 · ' + field.name,
    width: 168,
    ellipsis: true,
    headerQuery: field.searchable ? true as const : 'resize' as const,
    headerFilterGroup: field.searchable ? module : undefined,
    headerFilterField: field.code,
    companyDisplay: (row: object) => display(row, 'note_' + field.code),
  })));
  const values = (row: object) => Object.fromEntries(columns.value.map((c) => [c.dataIndex, c.companyDisplay(row)]));

  function params<T extends HeaderQuery>(input: T): T & NoteQuery {
    const result: T & NoteQuery = { ...input };
    const sort = input.headerSort;
    if (sort?.field.startsWith('note_')) {
      delete result.headerSort;
      const field = searchable.value.find((f) => 'note_' + f.field.code === sort.field);
      if (field) {
        result.noteSort = field.field.code;
        result.noteAsc = sort.asc;
      }
    }
    const selected = filterValues(searchable.value, filters.value);
    if (Object.keys(selected).length) result.noteFilter = JSON.stringify(selected);
    return result;
  }
  function reset() {
    filters.value = {};
  }
  function retain(keys: Set<string>) {
    if (suspended.value) return false;
    const kept = Object.entries(filters.value).filter(([key]) => keys.has('note_' + key));
    if (kept.length === Object.keys(filters.value).length) return false;
    filters.value = Object.fromEntries(kept);
    return true;
  }
  watch(searchable, (visible) => {
    if (suspended.value) return;
    filters.value = activePreset({ pins: [], values: filters.value }, visible).values;
  });
  return { module, active, suspended, fields, filters, searchable, columns, values, display, params, reset, retain };
}

export type ReportNoteState = ReturnType<typeof useReportNote>;
