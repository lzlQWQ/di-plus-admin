<template>
  <a-button v-if="allowed" data-design-button="批量报价" :disabled="disabled || !targets.length || busy || open" @click="start">批量报价</a-button>
  <RecordPanel
    :open="open"
    title="批量报价"
    :initial-dock-width="1120"
    :busy="busy"
    :dirty="dirty"
    :draft="{ common, entries }"
    :save-changes="uncertain ? undefined : submit"
    save-label="生成报价草稿"
    @close="close"
  >
    <div v-if="current" ref="batch" class="batch">
      <a-alert v-if="uncertain" type="warning" show-icon :message="uncertain" />
      <div class="shared">
        <a-form layout="vertical" class="fields">
          <a-form-item v-for="k in sharedKeys" :key="k" :label="captions[k]" required>
            <SampleField
              kind="quote"
              :field="k"
              :label="captions[k]"
              :row="common"
              :readonly="locked"
              @change="(v?: string, label?: string) => assign(common, k, v, label)"
            />
          </a-form-item>
        </a-form>
        <span>共 {{ entries.length }} 款，每款生成一张独立草稿。客户、日期和单头动态字段共用。</span>
      </div>
      <InlineFields v-if="extra.visible.value.length || extra.problem.value" :disabled="locked" :unsaved="true" />
      <RecordTable
        ref="styleTable"
        class="quote-styles"
        :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_BATCH_STYLES"
        :columns="styleColumns"
        :data-source="entries"
        :custom-row="styles.customRow"
        :row-key="styleKey"
        :row-selection="styleSelection"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(136px, 29dvh, 362px)' }"
        @local-rows="syncStyles"
      >
        <template #action>
          <strong>款号对照</strong>
          <span class="hint">选中款号维护下方用料。已带入用料的款色、尺码需先清空用料再改。</span>
          <a-button v-if="styleTable?.hasQuery" @click="styleTable.reset()">清除筛选和排序</a-button>
          <span v-if="visibleStyles.length !== entries.length" role="status"
            >当前显示 {{ visibleStyles.length }} 款，仍按全部 {{ entries.length }} 款生成</span
          >
        </template>
        <template #bodyCell="{ column, record, index }">
          <template v-if="column.dataIndex === 'code'">
            <strong>{{ record.code }}</strong>
            <div class="hint">{{ record.name }}</div>
          </template>
          <template v-else-if="column.dataIndex === 'count'">{{ record.quote.lines.length }}</template>
          <strong v-else-if="column.dataIndex === 'amount'">{{ checkStyle(record)?.amount ?? '—' }}</strong>
          <template v-else-if="column.dataIndex === 'check'">
            <a-tag :color="checkStyle(record)?.issue ? 'warning' : 'success'">{{ checkStyle(record)?.label }}</a-tag>
          </template>
          <div
            v-else
            :title="['color', 'size'].includes(column.dataIndex) && record.quote.lines.length ? '请先移除本款用料，再改款色或尺码' : undefined"
            @focusin="selectStyle(record)"
            @click="selectStyle(record)"
          >
            <SampleField
              kind="quote"
              :field="column.dataIndex"
              :row="record.quote"
              :label="(record.code || '第 ' + (index + 1) + ' 款') + ' ' + captions[column.dataIndex]"
              :parent="record.quote.styleId"
              :readonly="locked || (['color', 'size'].includes(column.dataIndex) && !!record.quote.lines.length)"
              @change="(value?: string) => editStyle(record, column.dataIndex, value)"
            />
          </div>
        </template>
        <template #emptyText><a-empty description="没有匹配的款号，可清除筛选后重选" /></template>
      </RecordTable>
      <p v-if="!currentVisible" class="hint">当前款号已被筛选隐藏，请选中其他可见款号或清除筛选。</p>
      <template v-else>
        <div class="section">
          <strong>{{ current.code }} · {{ current.name }} · 用料 {{ current.quote.lines.length }} 行</strong>
          <QuoteMaterials
            :key="current.quote.styleId"
            :id="current.quote.styleId"
            :loss="write('lossRate')"
            :color-name="String(current.quote.color || '')"
            :size-name="String(current.quote.size || '')"
            :disabled="locked"
            :lines="current.quote.lines"
            :spec="write('spec')"
            :note="write('lineRemark')"
            @append="append"
            @refresh="refreshMaterials"
          />
          <a-button danger :disabled="locked || !selected.length" @click="removeSelected"
            >移除所选{{ selected.length ? '（' + selected.length + '）' : '' }}</a-button
          >
          <a-button v-if="lineTable?.hasQuery" @click="lineTable.reset()">清除用料筛选和排序</a-button>
          <span v-if="current.quote.lines.length && currentCheck?.issue" class="hint" role="status">{{ currentCheck.issue }}</span>
          <strong v-if="showAmount" class="total">预计报价 {{ currentCheck?.amount ?? '—' }} 元</strong>
        </div>
        <RecordTable
          ref="lineTable"
          :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_QUOTES"
          @local-rows="syncLines"
          :key="'lines-' + current.quote.styleId"
          :columns="columns"
          :data-source="current.quote.lines"
          :row-key="rowKey"
          :row-selection="selection"
          size="small"
          bordered
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'max(225px, calc(100dvh - 530px))' }"
        >
          <template #bodyCell="{ column, record }">
            <span v-if="column.dataIndex === 'materialId'">{{ record.materialName }}</span>
            <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="!locked" />
            <SampleField
              v-else
              kind="quote"
              :field="column.dataIndex"
              :label="captions[column.dataIndex]"
              :row="record"
              :readonly="locked"
              @change="(v?: string) => (record[column.dataIndex] = v)"
            />
          </template>
        </RecordTable>
      </template>
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ uncertain ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :disabled="locked" :loading="busy" @click="submit">生成 {{ entries.length }} 张报价草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRecordList } from '/@/components/framework/record-list';
  import { compareNumber } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { Item } from '/@/api/business/product/item/item-model';
  import { captions, changes, labelKey, numeric, type DocumentRow, type Line } from '/@/api/business/sample/sample-api';
  import { detailHeader } from '../design/detail-page';
  import { quoteBatchApi, type QuoteDraft } from '/@/api/business/sample/quote-batch-api';
  import InlineFields from '../design/inline-fields.vue';
  import RowCell from '../design/row-cell.vue';
  import { useInlineFields } from '../design/inline';
  import { useRowColumns, provideRowSheet } from '../design/row-columns';
  import { mainViolation } from '../design/value-rule';
  import SampleField from './field.vue';
  import QuoteMaterials from './quote-materials.vue';
  import { invalidDecimal, previewAmount } from './quote-actions';

  const props = defineProps<{ targets: Item[]; disabled: boolean }>();
  type Entry = { code?: string; name?: string; styleVersion: number; quote: DocumentRow & { styleId: string; lines: Line[] } };
  const user = useUserStore();
  const sharedKeys = ['customerId', 'date'];
  const fixed = [...sharedKeys, 'styleId', 'lines', 'materialId', 'quantity', 'price'];
  const write = (k: string) => user.canViewField('sampleQuote', k) && user.canEditField('sampleQuoteCreate', k);
  const allowed = computed(
    () =>
      user.permissionsReady &&
      ['sample:quote:query', 'sample:quote:batchCreate', 'sample:quote:add', 'product:item:query', 'customer:archive:query'].every((k) =>
        user.hasPermission(k)
      ) &&
      user.canViewField('customer', 'name') &&
      ['materials', 'code', 'name', 'colors', 'sizes'].every((k) => user.canViewField('productItem', k)) &&
      [
        ['material:item:query', 'materialItem'],
        ['material:accessory:query', 'materialAccessory'],
      ].some(([op, mod]) => user.hasPermission(op) && user.canViewField(mod, 'name') && user.canViewField(mod, 'code')) &&
      fixed.every(write)
  );
  const open = ref(false),
    busy = ref(false),
    uncertain = ref(''),
    initial = ref(''),
    common = ref<Line>({}),
    entries = ref<Entry[]>([]);
  const batch = shallowRef<HTMLElement>();
  const wide = ref(false);
  watch(batch, (node, _, cleanup) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (wide.value = entry.contentRect.width >= 680));
    observer.observe(node);
    cleanup(() => observer.disconnect());
  });
  const styleKey = (entry: Entry) => entry.quote.styleId;
  const styles = useRecordList(() => entries.value, { key: styleKey, disabled: () => busy.value });
  const styleTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const lineTable = shallowRef<{ hasQuery: boolean; reset(): void }>();
  const visibleStyles = shallowRef<Entry[]>([]);
  const visibleLines = shallowRef<Line[]>([]);
  const current = computed(() => styles.current);
  const currentVisible = computed(() => !!current.value && visibleStyles.value.includes(current.value));
  const styleSelection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: current.value ? [styleKey(current.value)] : [],
    getCheckboxProps: (entry: Entry) => ({ disabled: busy.value, 'aria-label': '选择款号 ' + entry.code }),
    onSelect: selectStyle,
  }));
  function syncStyles(rows: Entry[]) {
    visibleStyles.value = rows;
  }
  function selectStyle(entry: Entry) {
    if (!busy.value && visibleStyles.value.includes(entry)) styles.locate(styleKey(entry));
  }
  function editStyle(entry: Entry, key: string, value?: string) {
    if (locked.value || !styleKeys.value.includes(key) || !visibleStyles.value.includes(entry)) return;
    if (['color', 'size'].includes(key) && entry.quote.lines.length) return;
    selectStyle(entry);
    entry.quote[key] = value;
  }
  const extra = useInlineFields('sampleQuote'),
    cols = useRowColumns(extra.design);
  provideRowSheet(
    () => current.value?.quote ?? {},
    () => write('lines')
  );
  const dirty = computed(
    () => open.value && !uncertain.value && (extra.dirty.value || initial.value !== JSON.stringify([common.value, entries.value]))
  );
  const locked = computed(() => !open.value || props.disabled || busy.value || !!uncertain.value || !allowed.value || !extra.ready.value);
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const required = (key: string) => fixed.includes(key) || !!appearance.value?.requiredFields?.includes(key);
  const styleKeys = computed(() =>
    ['color', 'size', 'laborCost', 'otherCost', 'profitRate', 'remark'].filter((k) => write(k) && extra.design.shown(k))
  );
  const showAmount = computed(() => user.canViewField('sampleQuote', 'amount'));
  // 每款独立试算。输入一项时不重复校验其他款号的全部用料和动态字段。
  function checkEntry(entry: Entry) {
    return computed(() => {
      const issue = validate(entry.quote, false);
      const label = !entry.quote.lines.length ? '待带入用料' : issue ? '待核对' : '已填写';
      return { issue, label, amount: showAmount.value ? previewAmount(entry.quote) : undefined };
    });
  }
  const checks = computed(() => new Map(entries.value.map((entry) => [styleKey(entry), checkEntry(entry)])));
  const checkStyle = (entry: Entry) => checks.value.get(styleKey(entry))?.value;
  const currentCheck = computed(() => current.value && checkStyle(current.value));
  const styleColumns = computed(() => [
    {
      dataIndex: 'code',
      title: '款号 / 名称',
      width: 182,
      configurable: false,
      fixed: wide.value ? 'left' : undefined,
      headerValue: (entry: Entry) => [entry.code, entry.name].filter(Boolean).join(' '),
    },
    {
      dataIndex: 'check',
      title: '填写检查',
      width: 122,
      configurable: false,
      headerValue: (entry: Entry) => checkStyle(entry)?.label || '',
    },
    { dataIndex: 'count', title: '用料行', width: 102, align: 'right', ...detailHeader(true, (entry: Entry) => entry.quote.lines.length) },
    ...(showAmount.value
      ? [
          {
            dataIndex: 'amount',
            title: '预计报价（元）',
            width: 154,
            align: 'right',
            ...detailHeader(true, (entry: Entry) => checkStyle(entry)?.amount),
          },
        ]
      : []),
    ...styleKeys.value.map((key) => ({
      dataIndex: key,
      title: captions[key] + (required(key) ? ' *' : ''),
      ...detailHeader(numeric.has(key), (entry: Entry) => entry.quote[key]),
      width: key === 'remark' ? 208 : 152,
    })),
  ]);
  const lineKeys = computed(() => ['materialId', 'spec', 'quantity', 'lossRate', 'price', 'lineRemark'].filter(write));
  const columns = computed(() => [
    ...lineKeys.value.map((k) => ({
      dataIndex: k,
      title: captions[k] + (required(k) ? ' *' : ''),
      ...detailHeader(numeric.has(k), (row: Line) => row[labelKey(k)]),
      width: k === 'materialId' ? 250 : 160,
      fixed: k === 'materialId' && wide.value ? 'left' : undefined,
    })),
    ...cols.columns('lines'),
  ]);
  let session = captureSession(),
    seq = 0;
  const keys = new WeakMap<Line, number>();
  function rowKey(row: Line) {
    if (!keys.has(row)) keys.set(row, ++seq);
    return keys.get(row)!;
  }
  const selected = ref<number[]>([]);
  function syncLines(rows: Line[]) {
    visibleLines.value = rows;
    const keys = new Set(rows.map(rowKey));
    selected.value = selected.value.filter((key) => keys.has(key));
  }
  const selection = computed(() => ({
    selectedRowKeys: selected.value,
    getCheckboxProps: () => ({ disabled: locked.value }),
    onChange(ids: number[]) {
      if (locked.value || !currentVisible.value) return;
      const keys = new Set(visibleLines.value.map(rowKey));
      selected.value = ids.filter((id) => keys.has(id));
    },
  }));
  watch(
    [current, currentVisible],
    ([entry, shown]) => {
      selected.value = [];
      visibleLines.value = shown && entry ? entry.quote.lines : [];
    },
    { flush: 'sync' }
  );
  function removeSelected() {
    if (locked.value || !current.value || !currentVisible.value || !selected.value.length) return;
    const ids = new Set(selected.value);
    const visible = new Set(visibleLines.value);
    current.value.quote.lines = current.value.quote.lines.filter((line) => !visible.has(line) || !ids.has(rowKey(line)));
    selected.value = [];
  }
  function assign(row: Line, key: string, value?: string, label?: string) {
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = label;
  }
  function close() {
    open.value = false;
    styles.locate(undefined);
    visibleStyles.value = [];
    entries.value = [];
    common.value = {};
    extra.reset();
  }
  watch(() => user.permissionVersion, close);
  onBeforeUnmount(close);
  async function start() {
    if (open.value || !allowed.value || busy.value || props.disabled || !props.targets.length) return;
    if (props.targets.length > 20) return message.warning('一次最多选择 20 款');
    if (props.targets.some((t) => t.ownerSetId || t.disabledFlag || t.version == null)) return message.warning('请选择已启用的独立款号或套装');
    session = captureSession();
    common.value = { date: dayjs().format('YYYY-MM-DD') };
    entries.value = props.targets.map((t) => ({ code: t.code, name: t.name, styleVersion: t.version, quote: { styleId: t.id, lines: [] } }));
    visibleStyles.value = entries.value;
    styles.locate(styleKey(entries.value[0]));
    initial.value = JSON.stringify([common.value, entries.value]);
    uncertain.value = '';
    open.value = true;
    await extra.load();
  }
  function refreshMaterials(lines: Line[]) {
    if (
      !currentVisible.value ||
      !current.value ||
      locked.value ||
      !isCurrentSession(session) ||
      !['lossRate', 'quantity', 'spec', 'lines', 'price'].every(write)
    )
      return;
    current.value.quote.lines = lines;
    lineTable.value?.reset();
    syncLines(lines);
    selected.value = [];
  }
  function append(lines: Line[]) {
    if (locked.value || !current.value || !currentVisible.value || !isCurrentSession(session)) return;
    const target = current.value.quote.lines;
    if (entries.value.reduce((n, e) => n + e.quote.lines.length, 0) + lines.length > 500) return message.warning('本批次合计最多 500 行用料');
    target.push(...lines);
    lineTable.value?.reset();
    syncLines(target);
  }
  function validate(quote: DocumentRow, shared = true) {
    const keys = [...(shared ? sharedKeys : []), 'styleId', ...styleKeys.value];
    for (const key of keys) {
      const value = String(quote[key] ?? '').trim();
      if (!value && required(key)) return '请填写' + captions[key];
      if (value && ['laborCost', 'otherCost', 'profitRate'].includes(key) && invalidDecimal(value))
        return captions[key] + '须为非负数，最多 18 位整数和 8 位小数';
    }
    const issue = mainViolation(appearance.value, quote, undefined, write);
    if (issue) return captions[issue.key] + issue.message;
    if (!quote.lines?.length) return '请带入款号用料';
    for (const [index, row] of quote.lines.entries()) {
      if (
        row.lossRate != null &&
        row.lossRate !== '' &&
        (invalidDecimal(row.lossRate) || (compareNumber(String(row.lossRate).trim(), '100') ?? 1) > 0)
      )
        return '第 ' + (index + 1) + ' 行损耗率须在 0 到 100 之间';
      if (invalidDecimal(row.quantity, true) || invalidDecimal(row.price))
        return '第 ' + (index + 1) + ' 行数量须大于零，单价须为非负数，最多 18 位整数和 8 位小数';
    }
    return cols.missing(quote, undefined, () => true)?.message;
  }
  async function submit() {
    if (!open.value || !entries.value.length || locked.value || !isCurrentSession(session) || !extra.validate()) return;
    const body: QuoteDraft[] = [];
    for (const entry of entries.value) {
      const row = { ...entry.quote, ...common.value };
      const error = validate(row);
      if (error) {
        if (!visibleStyles.value.includes(entry)) styleTable.value?.reset();
        styles.locate(styleKey(entry));
        lineTable.value?.reset();
        await nextTick();
        batch.value?.querySelector?.<HTMLElement>('.quote-styles tr[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
        message.warning(entry.code + ' · ' + error);
        return;
      }
      const lines = entry.quote.lines.map((line) => changes(line, undefined, lineKeys.value));
      cols.prepare('lines', row, undefined, lines);
      body.push({
        styleVersion: entry.styleVersion,
        quote: extra.attach({ ...changes(row, undefined, [...sharedKeys, 'styleId', ...styleKeys.value]), lines }),
      });
    }
    busy.value = true;
    try {
      const result = await quoteBatchApi.create(body);
      if (!isCurrentSession(session) || !open.value) return;
      message.success('已生成 ' + result.data.length + ' 张草稿，请到报价单核对并审核');
      close();
    } catch (e) {
      if (!isCurrentSession(session) || !open.value) return;
      const { code } = readSaveFailure(e);
      if (!code || code === 30004) uncertain.value = '提交结果未确认，请关闭并到报价单核对，避免重复制单。';
      else if ([30038, 30002, 30005].includes(code)) uncertain.value = '数据或权限已变化，请关闭窗口后重新查询';
    } finally {
      busy.value = false;
    }
  }
</script>
<style scoped>
  .batch {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  .shared,
  .section {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .shared .fields {
    flex: 1 1 400px;
  }
  .shared span,
  .quote-styles :deep(.value),
  .hint {
    color: var(--di-secondary);
    margin: 0;
  }
  .section,
  .quote-styles :deep(td) {
    overflow-wrap: anywhere;
  }
  .quote-styles :deep(.ant-tag) {
    margin: 0;
  }
  .total {
    margin-inline-start: auto;
    color: var(--di-link);
  }
  .fields {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(152px, 100%), 1fr));
  }
  .fields :deep(.ant-form-item) {
    margin-bottom: 0;
  }
</style>
