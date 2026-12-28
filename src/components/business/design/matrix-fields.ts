import { computed, ref, shallowRef } from 'vue';
import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
import { getRequest } from '/@/lib/axios';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { changedValues, fieldIssue, provideDesign, type Visible, type Values } from './page-design';

type Source = { id: string; version: number; extensions?: Values; editable: boolean };
type Row = { rowKey: string; id?: string; version?: number };
type Column = { dataIndex?: string; title?: unknown };

// 两种批量编辑页共享行值和权限，始终按行键缓存草稿，不按排序后的行号绑定。
export function useMatrixFields<R extends Row>(module: 'materialControl' | 'productSizePart', writable: (row: R) => boolean) {
  provideHeaderFilters();
  const design = provideDesign(module, true);
  const original = shallowRef(new Map<string, Source>());
  const drafts = ref<Record<string, Values>>({});
  const fields = computed(() => design.fields.value.filter(({ field }) => design.shown(field.code)));

  async function read(rows: { id: string; version: number }[], extensionFilter?: string) {
    const result = new Map<string, Source>();
    const session = captureSession();
    for (let i = 0; i < rows.length; i += 150) {
      const batch = rows.slice(i, i + 150);
      const { data } = (await getRequest('/admin/pageFields/' + module + '/page', {
        ids: batch.map((row) => row.id).join(','),
        size: batch.length,
        extensionFilter,
      })) as unknown as { data: { rows: Source[] } };
      if (!isCurrentSession(session)) return new Map<string, Source>();
      for (const item of data.rows) result.set(String(item.id), item);
      for (const row of batch) {
        const item = result.get(row.id);
        if (!item && extensionFilter) continue;
        if (!item || item.version !== row.version) throw new Error('记录已变更，请刷新后再编辑动态字段');
      }
    }
    return result;
  }
  function reset(source?: Map<string, Source>) {
    if (source) original.value = source;
    drafts.value = {};
  }
  function initial(row: R): Values {
    return (row.id && original.value.get(row.id)?.extensions) || {};
  }
  const values = (row: R) => drafts.value[row.rowKey] ?? initial(row);
  const editable = (row: R) => writable(row) && (!row.id || !!original.value.get(row.id)?.editable);
  function change(row: R, item: Visible, next: string[]) {
    if (!editable(row) || !(row.id ? item.edit : item.create)) return;
    drafts.value[row.rowKey] = { ...values(row), [item.field.code]: next };
  }
  function patch(row: R) {
    if (!editable(row) || !drafts.value[row.rowKey]) return;
    const changed = changedValues(fields.value, values(row), initial(row), !row.id);
    if (Object.keys(changed).length) return changed;
  }
  function issue(row: R) {
    if (editable(row)) return fieldIssue(fields.value, values(row), initial(row), !row.id);
  }
  function columns(base: readonly Column[]) {
    const items = new Map(fields.value.map((item) => [item.field.code, item]));
    const result: Column[] = base.map((column) => {
      const item = items.get(column.dataIndex ?? '');
      if (!item) {
        const code = column.dataIndex;
        if (!code || !design.fields.value.some(({ field }) => field.code === code)) return column;
        return { ...column, companyDisplay: (row: R) => design.display(code, { extensions: values(row) }) };
      }
      items.delete(item.field.code);
      return {
        ...column,
        title: item.field.name + (item.field.required && (item.create || item.edit) ? ' *' : ''),
        companyDisplay: undefined,
        customRender: undefined,
        matrixFields: [item],
        width: 190,
      };
    });
    // 不列出的表单字段仍可在行内展开填写，避免必填项没有录入入口。
    if (items.size) {
      const more = { title: '更多字段', key: 'matrixMore', width: 108, matrixFields: [...items.values()], grouped: true, headerQuery: false };
      result.splice(Math.min(3, result.length), 0, more);
    }
    return result;
  }
  return { design, read, reset, editable, values, change, patch, issue, missing: (row: R) => issue(row)?.field.name, columns };
}
