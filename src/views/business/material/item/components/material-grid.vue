<template>
  <section v-if="visited" v-show="active" class="material-grid" :data-section="title" :data-change-field="group">
    <div ref="host" class="material-grid-body">
      <RecordTable
        ref="table"
        :table-id="tableId"
        :columns="columns"
        :data-source="active ? model : []"
        :row-key="rowKey"
        :custom-row="rowAttrs"
        :pagination="false"
        :scroll="{ x: 'max-content', y: height }"
        size="small"
        bordered
        @local-rows="syncRows"
        @query-change="editing = undefined"
      >
        <template #action>
          <a-button v-if="editable && canAdd" :data-design-button="addLabel" type="primary" :disabled="busy || atLimit" @click="append">
            {{ addLabel }}
          </a-button>
          <RowSettings v-if="group !== 'locations'" :group="group" :disabled="busy" />
          <slot name="action" />
          <a-button v-if="table?.hasQuery" @click="reset">清除筛选与排序</a-button>
          <span class="material-count" role="status">
            {{ visible.length === model.length ? '共 ' + model.length + ' 行' : '显示 ' + visible.length + ' / ' + model.length + ' 行' }}
          </span>
        </template>
        <template #emptyText>
          <a-empty :description="model.length ? '没有匹配的明细' : '暂无' + title">
            <a-button v-if="table?.hasQuery" @click="reset">查看全部</a-button>
          </a-empty>
        </template>
        <template #bodyCell="{ record, column }">
          <span v-if="column.dataIndex === 'seq'">{{ indexOf(record) + 1 }}</span>
          <div v-else-if="column.dataIndex === 'actions'" class="material-actions">
            <template v-if="reorder">
              <a-button
                v-for="step in [-1, 1]"
                :key="step"
                size="small"
                type="text"
                :data-design-button="actionPrefix + (step === -1 ? '·上移' : '·下移')"
                :title="table?.hasQuery ? '清除筛选与排序后可调整顺序' : step === -1 ? '上移' : '下移'"
                :aria-label="(step === -1 ? '上移' : '下移') + '第 ' + (indexOf(record) + 1) + ' 行'"
                :disabled="!canMove(record, step)"
                @click="move(record, step)"
              ><ArrowUpOutlined v-if="step === -1" /><ArrowDownOutlined v-else /></a-button>
            </template>
            <a-button
              v-if="!mayRemove || mayRemove(record)"
              size="small"
              type="link"
              danger
              :data-design-button="actionPrefix + '·移除'"
              :aria-label="'移除第 ' + (indexOf(record) + 1) + ' 行'"
              :disabled="busy"
              @click="move(record, 0)"
            >移除</a-button>
          </div>
          <RowCell v-else-if="column.dynamic" :group="group" :rows="[record]" :item="column.dynamic" :editable="editable && !busy" />
          <slot
            v-else
            :row="record"
            :column="column"
            :index="indexOf(record)"
            :line="rowKey(record)"
            :label="'第 ' + (indexOf(record) + 1) + ' 行' + column.title"
            :patch="patch"
            :set-default="setDefault"
          />
        </template>
      </RecordTable>
      <div v-if="$slots.footer" class="material-grid-foot"><slot name="footer" /></div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, shallowRef, toRaw, watch } from 'vue';
  import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';

  const props = withDefaults(defineProps<{
    group: 'specs' | 'seasons' | 'units' | 'locations' | 'elements' | 'attributes' | 'risks';
    title: string;
    addLabel: string;
    tableId: number;
    fields: readonly object[];
    active: boolean;
    editable: boolean;
    busy: boolean;
    canAdd?: boolean;
    newRow?: () => object;
    mayRemove?: (row: object) => boolean;
    reorder?: boolean;
  }>(), { canAdd: true });
  const model = defineModel<object[]>({ default: () => [] });
  const emit = defineEmits<{ visible: [keys: string[]] }>();
  const host = ref<HTMLElement>();
  const table = shallowRef<{ reset(): void; hasQuery: boolean }>();
  const visited = ref(false);
  const height = ref(330);
  const width = ref(0);
  const visible = shallowRef<readonly object[]>([]);
  const actionPrefix = computed(() => props.group === 'specs' ? '规格' : props.title);
  const atLimit = computed(() => props.group !== 'locations' && model.value.length >= 100);
  const rowColumns = useRowColumns();

  // 身份只存在于表格内部。未保存行换序、校验或替换对象时沿用原键，不把临时键提交给接口。
  const draftKeys = new WeakMap<object, string>();
  let sequence = 0;
  function rowKey(row: object): string {
    const id = Reflect.get(row, 'id');
    if (id) return id;
    const raw = toRaw(row);
    if (!draftKeys.has(raw)) draftKeys.set(raw, 'draft-' + ++sequence);
    return draftKeys.get(raw)!;
  }
  const indexes = computed(() => new Map(model.value.map((row, index) => [rowKey(row), index])));
  const visibleKeys = computed(() => new Set(visible.value.map(rowKey)));
  const indexOf = (row: object) => indexes.value.get(rowKey(row)) ?? -1;
  const editing = shallowRef<{ key: string; before: object }>();
  // 单行文本和数值可用回车继续同列录入。中文选字、选择器和多行说明保留原按键行为。
  function nextInput(event: KeyboardEvent) {
    const input = event.target;
    if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      !(input instanceof HTMLInputElement) || !input.matches('input.ant-input,.ant-input-number-input')) return;
    const cell = input.closest('td');
    const row = cell?.parentElement;
    if (!row || !cell) return;
    event.preventDefault();
    const next = event.shiftKey ? row.previousElementSibling : row.nextElementSibling;
    if (!next?.matches('tr[data-material-index]')) return;
    const target = next.children[cell.cellIndex]?.querySelector<HTMLInputElement>('input:not(:disabled)');
    if (!target) return;
    focusField(target);
    target.select();
  }
  function rowAttrs(row: object) {
    return {
      'data-material-index': indexOf(row),
      'data-spec-index': props.group === 'specs' ? indexOf(row) : undefined,
      onKeydown: nextInput,
      onFocusin() {
        if (table.value?.hasQuery && editing.value?.key !== rowKey(row)) editing.value = { key: rowKey(row), before: { ...row } };
      },
      onFocusout(event: FocusEvent) {
        if (editing.value?.key === rowKey(row) && !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) {
          editing.value = undefined;
        }
      },
    };
  }
  // 输入筛选列时沿用进入该行时的查排值，避免字还没输完就被过滤或移动。
  const columns = computed(() => {
    const lockedLeft = width.value >= 740 ? 'left' : undefined;
    const extra = props.group === 'locations' ? [] : rowColumns.columns(props.group);
    return [
      { dataIndex: 'seq', title: '行号', width: 56, align: 'center', headerQuery: false, fixed: lockedLeft },
      ...[...props.fields, ...extra].map((item, i) => {
        const field = Reflect.get(item, 'dataIndex');
        const read = Reflect.get(item, 'headerValue');
        const resizeOnly = Reflect.get(item, 'headerQuery') === 'resize' && !read;
        return {
          ...item,
          ...(i === 0 ? { fixed: lockedLeft, configurable: false } : {}),
          headerValue: resizeOnly ? undefined : (row: object) => {
            const source = editing.value?.key === rowKey(row) ? editing.value.before : row;
            return read ? read(source) : Reflect.get(source, field);
          },
        };
      }),
      ...(props.editable ? [{
        dataIndex: 'actions', title: '操作', headerQuery: false, width: props.reorder ? 142 : 82, align: 'center',
        fixed: width.value >= 900 ? 'right' : undefined,
      }] : []),
    ];
  });
  function syncRows(rows: readonly object[]) {
    visible.value = rows;
    if (props.group === 'locations') emit('visible', rows.map(rowKey));
  }
  function reset() {
    editing.value = undefined;
    table.value?.reset();
  }
  function replace(row: object, values: object) {
    const next = { ...row, ...values };
    draftKeys.set(next, rowKey(row));
    return next;
  }
  function patch(key: string, values: object) {
    const index = indexes.value.get(key);
    if (index === undefined || !visibleKeys.value.has(key) || !props.active || !props.editable || props.busy) return;
    model.value = model.value.map((row, i) => i === index ? replace(row, values) : row);
  }
  function setDefault(key: string, field: string, checked: boolean) {
    if (!indexes.value.has(key) || !visibleKeys.value.has(key) || !props.active || !props.editable || props.busy) return;
    model.value = model.value.map((row) => {
      const value = checked && key === rowKey(row);
      return !!Reflect.get(row, field) === value ? row : replace(row, { [field]: value });
    });
  }
  function canMove(row: object, step: number) {
    const index = indexOf(row);
    if (index < 0 || !visibleKeys.value.has(rowKey(row)) || !props.active || !props.editable || props.busy) return false;
    if (!step) return !props.mayRemove || props.mayRemove(model.value[index]);
    return !!props.reorder && !table.value?.hasQuery && index + step >= 0 && index + step < model.value.length;
  }
  function move(row: object, step: number) {
    if (!canMove(row, step)) return;
    const index = indexOf(row);
    const next = [...model.value];
    const [current] = next.splice(index, 1);
    if (step) next.splice(index + step, 0, current);
    model.value = next;
  }
  async function append() {
    if (!props.active || !props.editable || !props.canAdd || props.busy || atLimit.value) return;
    const index = model.value.length;
    model.value = [...model.value, props.newRow?.() ?? {}];
    await reveal(index);
  }
  function focusField(control: HTMLElement) {
    control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // 定位非固定列时，左右冻结区可能遮住浏览器认为已经可见的输入框。
    const body = control.closest<HTMLElement>('.ant-table-body');
    const line = control.closest('tr');
    if (body && line && !control.closest('.ant-table-cell-fix-left,.ant-table-cell-fix-right')) {
      const left = line.querySelector('.ant-table-cell-fix-left-last')?.getBoundingClientRect().right;
      const right = line.querySelector('.ant-table-cell-fix-right-first')?.getBoundingClientRect().left;
      const rect = control.getBoundingClientRect();
      if (left != null && rect.left < left) body.scrollLeft += rect.left - left - 8;
      else if (right != null && rect.right > right) body.scrollLeft += rect.right - right + 8;
    }
    control.focus({ preventScroll: true });
  }
  async function reveal(index: number, field?: string) {
    reset();
    await nextTick();
    const line = host.value?.querySelector?.<HTMLElement>('[data-material-index="' + index + '"]');
    if (!line) return;
    const fieldRoot = field ? line.querySelector<HTMLElement>('[data-material-field="' + field + '"]') : null;
    const control = (fieldRoot?.matches('input,textarea,button') ? fieldRoot : fieldRoot?.querySelector<HTMLElement>('input,textarea')) ??
      line.querySelector<HTMLElement>('input:not([disabled]),textarea:not([disabled]),button:not([disabled])');
    if (!control) return line.scrollIntoView({ block: 'nearest' });
    // 父表在校验期间暂时禁用控件，等忙态撤销后再聚焦。
    const focus = () => { if (control.isConnected && props.active) focusField(control); };
    if (control.matches(':disabled')) requestAnimationFrame(focus);
    else focus();
  }
  defineExpose({ reveal, patch });
  watch(() => props.active, active => {
    if (active) visited.value = true;
    else editing.value = undefined;
  }, { immediate: true });

  // 只在进入页签之后加载个人列设置，返回时保留筛选和列宽。窄屏释放固定列给输入组件。
  watch([host, () => props.active], ([element, active], _, cleanup) => {
    if (!element || !active || typeof ResizeObserver === 'undefined') return;
    const panel = element.closest<HTMLElement>('.record-panel-body');
    if (!panel) return;
    const observer = new ResizeObserver(() => {
      width.value = element.clientWidth;
      const header = element.querySelector<HTMLElement>('.ant-table-header, .ant-table-thead');
      if (!header) return;
      const top = header.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + panel.scrollTop;
      const foot = element.querySelector<HTMLElement>('.material-grid-foot')?.offsetHeight ?? 0;
      height.value = Math.max(158, Math.floor(panel.clientHeight - top - foot - 52));
    });
    observer.observe(element);
    observer.observe(panel);
    element.querySelectorAll('.table-btn-block,.ant-table-header,.material-grid-foot').forEach(target => observer.observe(target));
    cleanup(() => observer.disconnect());
  }, { flush: 'post' });
</script>

<style scoped lang="less">
  .material-grid {
    min-width: 0;
    padding: 12px;
    border-radius: var(--ant-border-radius-lg, 8px);
    background: var(--di-surface);
    @media (max-width: 540px) {
      padding: 8px;
    }
  }
  .material-grid-body {
    min-width: 0;
  }
  .material-grid-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding-top: 10px;
    overflow-wrap: anywhere;
  }
  .material-count {
    color: var(--di-secondary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .material-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .material-grid :deep(.ant-table-cell) {
    vertical-align: middle;
  }
  .material-grid :deep(.ant-input-number),
  .material-grid :deep(.ant-select) {
    width: 100%;
    min-width: 0;
  }
  .material-grid :deep(.ant-input-number-input) {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
